# Sweety

Sweety is a personal blood glucose journal built with React, Express, and PostgreSQL. Users can register, sign in, and manage one reading per time slot per day. Reports show the highest, lowest, average, and number of readings for the selected day, month-to-date, and the whole previous month.

![Sweety dashboard with daily readings and the three reports](screenshots/reports.png)

[Sign-in screen](screenshots/sign-in.png) · [Mobile dashboard](screenshots/mobile.png) · [Empty state and validation](screenshots/validation.png)

## Install and configure

Use Node.js 22.12 or newer and a running PostgreSQL 14+ instance. From the project root:

```sh
npm ci
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value into `JWT_SECRET` in `.env`. Set `DATABASE_URL` and `TEST_DATABASE_URL` to your PostgreSQL credentials. The example URLs match the databases and local role below.

## Set up PostgreSQL

Connect as a PostgreSQL administrator with `psql -d postgres` and run the following SQL. Use the sample password for local development only.

```sql
CREATE ROLE sweety WITH LOGIN PASSWORD 'sweety';
CREATE DATABASE sweety OWNER sweety;
CREATE DATABASE sweety_test OWNER sweety;
```

Create the application tables and optionally seed the demo account:

```sh
npm run db:setup
npm run seed
```

The seed command prints the report date to select and creates the following local demo login.

| Email | Password |
| --- | --- |
| `demo@sweety.example` | `SweetyDemo2026!` |

The seed uses the current app date by default. You can pass a date with `npm run seed -- 2026-12-12` to reproduce the report screenshot after that date. Re-running the seed leaves existing readings in the same slots in place.

## Run the server and client

```sh
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies API requests to Express. To run them in separate terminals, use `npm run server` and `npm run client`.

For a production build, run `npm run build` followed by `npm start`. Express serves the compiled UI and the API at [http://localhost:3000](http://localhost:3000) with the default port.

## Run tests

```sh
npm test
```

The integration tests call the Express API against PostgreSQL. The user in `TEST_DATABASE_URL` needs permission to create a schema in the test database. Each run creates and removes its own schema. Tests cover bcrypt hashing and login, input validation, concurrent duplicate submissions, account isolation, update and delete, and report date boundaries and rounding.

## API

All paths begin with `/api`. Reading and report requests require the bearer token returned by login. Dates use `YYYY-MM-DD` and slots are integers from 0 (Morning) to 3 (After dinner), in chronological order.

| Method | Path | Input |
| --- | --- | --- |
| POST | `/auth/register` | `name`, `email`, `password` |
| POST | `/auth/login` | `email`, `password` |
| GET | `/readings` | Optional `date` query |
| POST | `/readings` | `date`, `slot`, `value` |
| PUT | `/readings/:id` | `date`, `slot`, `value` |
| DELETE | `/readings/:id` | |
| GET | `/reports` | Optional `date` query, defaulting to today |

## Notes

- Dates are calendar days. The server uses one configurable time zone (`APP_TIME_ZONE`, default `Asia/Kolkata`) to decide which dates are in the future. The previous month is relative to the report date.
- The slot range and the unique constraint on user, date, and slot enforce the four-reading cap even when requests arrive concurrently.
- Sessions expire after eight hours. The frontend stores the token for the current browser tab and clears it on sign-out.
- With more time, I would add per-user time zones, server-managed sessions with revocation, sign-in rate limiting, and automated tests for the React form.
