import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { fileURLToPath } from 'node:url';
import { isDate, reportRanges, todayIn } from './dates.js';
import { slots } from '../shared/slots.js';

const readingColumns = "id, to_char(reading_date, 'YYYY-MM-DD') AS date, slot, value";

function readingError({ date, slot, value }, today) {
  if (value === undefined || value === null || value === '') return 'Please enter a glucose value.';
  if (!Number.isInteger(value) || value < 40 || value > 600) {
    return 'Enter a whole number between 40 and 600 mg/dl.';
  }
  if (!isDate(date)) return 'Please enter a valid date.';
  if (date > today) return 'Date cannot be in the future.';
  if (!Number.isInteger(slot) || slot < 0 || slot >= slots.length) return 'Please select a time slot.';
}

function emailFrom(body) {
  return typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
}

function summarize(rows, [start, end]) {
  const values = rows.filter(row => row.date >= start && row.date <= end).map(row => row.value);
  let highest = null;
  let lowest = null;
  let total = 0;
  for (const value of values) {
    highest = Math.max(highest ?? value, value);
    lowest = Math.min(lowest ?? value, value);
    total += value;
  }
  return {
    start, end, highest, lowest, count: values.length,
    average: values.length ? Math.round((total * 10) / values.length) / 10 : null,
  };
}

export function createApp({ pool, secret, timeZone = 'Asia/Kolkata' }) {
  if (!secret || secret.length < 32) throw new Error('Set JWT_SECRET to at least 32 characters.');
  const today = () => todayIn(timeZone);
  today();
  const app = express();
  const api = express.Router();
  app.disable('x-powered-by');
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  }, express.json({ limit: '10kb' }), api);

  api.post('/auth/register', async (req, res) => {
    const body = req.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = emailFrom(body);
    const { password } = body;
    if (!name || name.length > 100) return res.status(400).json({ error: 'Enter a name up to 100 characters.' });
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ error: 'Use at least 8 characters and at most 72 bytes for your password.' });
    }
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING',
      [name, email, hash],
    );
    if (!result.rowCount) return res.status(409).json({ error: 'An account already uses this email.' });
    res.status(201).json({ message: 'Account created. You can now sign in.' });
  });

  api.post('/auth/login', async (req, res) => {
    const body = req.body ?? {};
    const { password } = body;
    const { rows: [user] } = await pool.query(
      'SELECT id, name, email, password_hash FROM users WHERE email = $1', [emailFrom(body)],
    );
    if (!user || typeof password !== 'string' || Buffer.byteLength(password) > 72 ||
        !await bcrypt.compare(password, user.password_hash)) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    const token = jwt.sign({}, secret, { subject: String(user.id), expiresIn: '8h', algorithm: 'HS256' });
    res.json({ token, user: { name: user.name, email: user.email }, today: today() });
  });

  api.use((req, res, next) => {
    try {
      const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
      const { sub } = jwt.verify(token, secret, { algorithms: ['HS256'] });
      req.userId = Number(sub);
    } catch {
      return res.status(401).json({ error: 'Please sign in to continue.' });
    }
    next();
  });

  api.param('id', (req, res, next, id) => {
    if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) {
      return res.status(404).json({ error: 'Reading not found.' });
    }
    next();
  });

  api.get('/readings', async (req, res) => {
    const date = req.query.date;
    if (date !== undefined && !isDate(date)) return res.status(400).json({ error: 'Please enter a valid date.' });
    const { rows } = await pool.query(
      `SELECT ${readingColumns} FROM readings WHERE user_id = $1
       AND ($2::date IS NULL OR reading_date = $2) ORDER BY reading_date DESC, slot`,
      [req.userId, date ?? null],
    );
    res.json({ readings: rows });
  });

  async function saveReading(req, res) {
    const body = req.body ?? {};
    const error = readingError(body, today());
    if (error) return res.status(400).json({ error });
    const { date, slot, value } = body;
    const { id } = req.params;
    try {
      const result = id
        ? await pool.query(
          `UPDATE readings SET reading_date = $2, slot = $3, value = $4
           WHERE user_id = $1 AND id = $5 RETURNING ${readingColumns}`,
          [req.userId, date, slot, value, id],
        )
        : await pool.query(
          `INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)
           RETURNING ${readingColumns}`, [req.userId, date, slot, value],
        );
      if (!result.rowCount) return res.status(404).json({ error: 'Reading not found.' });
      res.status(id ? 200 : 201).json(result.rows[0]);
    } catch (error) {
      if (error.constraint !== 'unique_daily_slot') throw error;
      const { rows: [day] } = await pool.query(
        'SELECT COUNT(*)::int AS count FROM readings WHERE user_id = $1 AND reading_date = $2',
        [req.userId, date],
      );
      let message = `You already have an ${slots[slot]} reading for this date.`;
      if (slot === 0) message = 'You already have a Morning (fasting) reading for this date.';
      if (day.count === slots.length) message += ' You can add only 4 readings per day.';
      res.status(409).json({ error: message });
    }
  }
  api.post('/readings', saveReading);
  api.put('/readings/:id', saveReading);

  api.delete('/readings/:id', async (req, res) => {
    const result = await pool.query('DELETE FROM readings WHERE user_id = $1 AND id = $2', [
      req.userId, req.params.id,
    ]);
    if (!result.rowCount) return res.status(404).json({ error: 'Reading not found.' });
    res.sendStatus(204);
  });

  api.get('/reports', async (req, res) => {
    const currentDate = today();
    const date = req.query.date ?? currentDate;
    if (!isDate(date)) return res.status(400).json({ error: 'Please enter a valid date.' });
    if (date > currentDate) return res.status(400).json({ error: 'Date cannot be in the future.' });
    const ranges = reportRanges(date);
    const { rows } = await pool.query(
      `SELECT ${readingColumns} FROM readings WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3
       ORDER BY reading_date, slot`, [req.userId, ranges.monthly[0], date],
    );
    const reports = Object.fromEntries(
      Object.entries(ranges).map(([key, range]) => [key, summarize(rows, range)]),
    );
    reports.daily.readings = rows.filter(row => row.date === date);
    res.json({ ...reports, today: currentDate });
  });

  api.use((_req, res) => res.status(404).json({ error: 'API route not found.' }));
  app.use(express.static(fileURLToPath(new URL('../client/dist', import.meta.url))));
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    console.error(error);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}
