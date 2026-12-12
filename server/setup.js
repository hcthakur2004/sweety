import { connect, setup } from './db.js';

const pool = connect(process.env.DATABASE_URL);
try {
  await setup(pool);
  console.info('Database tables are ready.');
} finally {
  await pool.end();
}
