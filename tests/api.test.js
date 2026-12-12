import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import pg from 'pg';
import { createApp } from '../server/app.js';
import { setup } from '../server/db.js';

const secret = 'integration-test-secret-at-least-32-characters';
const password = 'ExamplePass123!';
const url = process.env.TEST_DATABASE_URL;
const schema = 'test_' + randomUUID().replaceAll('-', '');
let admin;
let pool;
let server;
let base;
let owner;
let stranger;

async function call(path, { method = 'GET', token, data } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(base + '/api' + path, { method, headers, body: JSON.stringify(data) });
  return { status: response.status, body: response.status === 204 ? null : await response.json(), headers: response.headers };
}

async function register(email) {
  return call('/auth/register', { method: 'POST', data: { name: 'Test Patient', email, password } });
}

async function login(email, suppliedPassword = password) {
  return call('/auth/login', { method: 'POST', data: { email, password: suppliedPassword } });
}

function add(data, token = owner) {
  return call('/readings', { method: 'POST', token, data });
}

before(async () => {
  assert.ok(url, 'Set TEST_DATABASE_URL to run integration tests.');
  admin = new pg.Pool({ connectionString: url });
  await admin.query(`CREATE SCHEMA ${schema}`);
  pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema} -c DateStyle=SQL,DMY` });
  await setup(pool);
  server = await new Promise(resolve => {
    const listener = createApp({ pool, secret }).listen(0, '127.0.0.1', () => resolve(listener));
  });
  base = `http://127.0.0.1:${server.address().port}`;
  for (const email of ['owner@example.test', 'stranger@example.test']) {
    assert.equal((await register(email)).status, 201);
  }
  owner = (await login('owner@example.test')).body.token;
  stranger = (await login('stranger@example.test')).body.token;
  assert.ok(owner && stranger);
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end();
  if (admin) {
    try {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  }
});

test('accounts hash passwords, normalize email, and protect private routes', async () => {
  const { rows: [user] } = await pool.query('SELECT password_hash FROM users WHERE email = $1', ['owner@example.test']);
  assert.notEqual(user.password_hash, password);
  assert.ok(await bcrypt.compare(password, user.password_hash));
  const signedIn = await login(' OWNER@example.test ');
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.headers.get('cache-control'), 'no-store');
  assert.equal((await login('owner@example.test', 'Incorrect')).status, 401);
  assert.equal((await register('OWNER@example.test')).status, 409);
  assert.equal((await call('/readings')).status, 401);
  assert.equal((await call('/reports', { token: 'invalid' })).status, 401);
});

test('reading validation rejects missing, fractional, out-of-range, future and invalid dates or slots', async () => {
  const valid = { date: '2024-03-10', slot: 0, value: 105 };
  const invalid = [
    [{ value: null }, /enter a glucose value/i],
    [{ value: 39 }, /between 40 and 600/i],
    [{ value: 601 }, /between 40 and 600/i],
    [{ value: 104.5 }, /whole number/i],
    [{ date: '2099-01-01' }, /future/i],
    [{ date: '2024-02-30' }, /valid date/i],
    [{ slot: 4 }, /time slot/i],
  ];
  for (const [overrides, message] of invalid) {
    const response = await add({ ...valid, ...overrides });
    assert.equal(response.status, 400);
    assert.match(response.body.error, message);
  }
});

test('the database enforces slot uniqueness under concurrent writes and limits the day to four', async () => {
  const date = '2024-02-02';
  const results = await Promise.all([
    add({ date, slot: 0, value: 40 }),
    add({ date, slot: 0, value: 40 }),
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  for (const slot of [1, 2, 3]) assert.equal((await add({ date, slot, value: 600 })).status, 201);
  const extra = await add({ date, slot: 2, value: 100 });
  assert.equal(extra.status, 409);
  assert.match(extra.body.error, /After lunch.*only 4 readings/);
  const { body } = await call(`/readings?date=${date}`, { token: owner });
  assert.equal(body.readings.length, 4);
});

test('users cannot read, edit, delete or report on another account’s readings', async () => {
  const date = '2024-04-05';
  const { body: reading } = await add({ date, slot: 1, value: 101 });
  const path = `/readings/${reading.id}`;
  const data = { date, slot: 1, value: 125 };
  assert.deepEqual((await call('/readings', { token: stranger })).body.readings, []);
  assert.equal((await call(`/reports?date=${date}`, { token: stranger })).body.daily.count, 0);
  assert.equal((await call(path, { method: 'PUT', token: stranger, data })).status, 404);
  assert.equal((await call(path, { method: 'DELETE', token: stranger })).status, 404);
  assert.equal((await call(path, { method: 'PUT', token: owner, data })).body.value, 125);
  assert.equal((await call(path, { method: 'DELETE', token: owner })).status, 204);
  assert.equal((await call(`/reports?date=${date}`, { token: owner })).body.daily.count, 0);
});

test('reports respect inclusive boundaries, leap day, rounding, and daily slot order', async () => {
  const token = stranger;
  const entries = [
    ['2024-01-31', 0, 500], ['2024-02-01', 1, 91], ['2024-02-29', 2, 110],
    ['2024-03-01', 1, 101], ['2024-03-15', 3, 133], ['2024-03-15', 0, 100], ['2024-03-16', 0, 580],
  ];
  for (const [date, slot, value] of entries) assert.equal((await add({ date, slot, value }, token)).status, 201);
  const { body } = await call('/reports?date=2024-03-15', { token });
  assert.deepEqual(body.monthly, {
    start: '2024-02-01', end: '2024-02-29', highest: 110, lowest: 91, average: 100.5, count: 2,
  });
  assert.deepEqual(body.monthToDate, {
    start: '2024-03-01', end: '2024-03-15', highest: 133, lowest: 100, average: 111.3, count: 3,
  });
  const { readings, ...daily } = body.daily;
  assert.deepEqual(daily, {
    start: '2024-03-15', end: '2024-03-15', highest: 133, lowest: 100, average: 116.5, count: 2,
  });
  assert.deepEqual(readings.map(row => row.slot), [0, 3]);
  const empty = (await call('/reports?date=2024-06-01', { token })).body;
  assert.deepEqual(empty.daily, {
    start: '2024-06-01', end: '2024-06-01', highest: null, lowest: null, average: null, count: 0, readings: [],
  });
});

test('a conflicting edit preserves the original reading', async () => {
  const date = '2024-05-21';
  const { body: original } = await add({ date, slot: 0, value: 104 });
  assert.equal((await add({ date, slot: 1, value: 119 })).status, 201);
  const conflict = await call(`/readings/${original.id}`, {
    method: 'PUT', token: owner, data: { date, slot: 1, value: 125 },
  });
  assert.equal(conflict.status, 409);
  assert.match(conflict.body.error, /After breakfast/);
  const { body } = await call(`/readings?date=${date}`, { token: owner });
  assert.deepEqual(body.readings[0], original);
});

test('reports cross the year boundary and round decimal ties up', async () => {
  const token = stranger;
  assert.equal((await add({ date: '2024-12-31', slot: 0, value: 150 }, token)).status, 201);
  for (let day = 1; day <= 5; day++) {
    const date = `2025-01-0${day}`;
    for (const slot of [0, 1, 2, 3]) {
      const value = day === 5 && slot === 3 ? 101 : 100;
      assert.equal((await add({ date, slot, value }, token)).status, 201);
    }
  }
  const { body, headers } = await call('/reports?date=2025-01-05', { token });
  assert.equal(headers.get('cache-control'), 'no-store');
  assert.equal(body.monthToDate.average, 100.1);
  assert.equal(body.monthToDate.count, 20);
  assert.deepEqual(body.monthly, {
    start: '2024-12-01', end: '2024-12-31', highest: 150, lowest: 150, average: 150, count: 1,
  });
});
