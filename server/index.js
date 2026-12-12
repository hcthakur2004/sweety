import { createApp } from './app.js';
import { connect } from './db.js';

const port = Number(process.env.PORT ?? 3000);
const pool = connect(process.env.DATABASE_URL);
const app = createApp({ pool, secret: process.env.JWT_SECRET, timeZone: process.env.APP_TIME_ZONE });
await pool.query('SELECT 1');
app.listen(port, () => console.info(`Sweety is available at http://localhost:${port}`));
