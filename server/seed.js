import bcrypt from 'bcrypt';
import { connect } from './db.js';
import { isDate, reportRanges, todayIn } from './dates.js';

const timeZone = process.env.APP_TIME_ZONE ?? 'Asia/Kolkata';
const today = todayIn(timeZone);
const date = process.argv[2] ?? today;
if (!isDate(date) || date > today) throw new Error('Pass a valid demo date on or before today (YYYY-MM-DD).');

const email = 'demo@sweety.example';
const password = 'SweetyDemo2026!';
const pool = connect(process.env.DATABASE_URL);
const client = await pool.connect();
try {
  const hash = await bcrypt.hash(password, 12);
  await client.query('BEGIN');
  const { rows: [user] } = await client.query(
    `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash RETURNING id`,
    ['Demo Patient', email, hash],
  );
  const ranges = reportRanges(date);
  const sample = [
    [date, 0, 104], [date, 1, 138], [date, 2, 152],
    [ranges.monthToDate[0], 0, 112], [ranges.monthToDate[0], 3, 143],
    [ranges.monthly[0], 0, 98], [ranges.monthly[0], 1, 124], [ranges.monthly[1], 2, 146],
  ];
  for (const [readingDate, slot, value] of sample) {
    await client.query(
      `INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, reading_date, slot) DO NOTHING`,
      [user.id, readingDate, slot, value],
    );
  }
  await client.query('COMMIT');
  console.info(`Demo account: ${email} / ${password}. Select ${date} in Reports.`);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
