CREATE TABLE IF NOT EXISTS users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS readings (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reading_date date NOT NULL,
  slot smallint NOT NULL CHECK (slot BETWEEN 0 AND 3),
  value smallint NOT NULL CHECK (value BETWEEN 40 AND 600),
  CONSTRAINT unique_daily_slot UNIQUE (user_id, reading_date, slot)
);
