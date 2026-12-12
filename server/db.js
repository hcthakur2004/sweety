import pg from 'pg';
import { readFile } from 'node:fs/promises';

export function connect(connectionString) {
  if (!connectionString) throw new Error('Set a PostgreSQL connection URL.');
  return new pg.Pool({ connectionString });
}

export async function setup(pool) {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
}
