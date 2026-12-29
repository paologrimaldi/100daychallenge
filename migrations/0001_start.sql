-- Accounts: the tables Better Auth expects (names and columns are its own).
CREATE TABLE "user" ("id" text NOT NULL PRIMARY KEY, "name" text NOT NULL, "email" text NOT NULL UNIQUE, "emailVerified" integer NOT NULL, "image" text, "createdAt" date NOT NULL, "updatedAt" date NOT NULL);
CREATE TABLE "session" ("id" text NOT NULL PRIMARY KEY, "expiresAt" date NOT NULL, "token" text NOT NULL UNIQUE, "createdAt" date NOT NULL, "updatedAt" date NOT NULL, "ipAddress" text, "userAgent" text, "userId" text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE);
CREATE TABLE "account" ("id" text NOT NULL PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL, "userId" text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date NOT NULL, "updatedAt" date NOT NULL);
CREATE TABLE "verification" ("id" text NOT NULL PRIMARY KEY, "identifier" text NOT NULL, "value" text NOT NULL, "expiresAt" date NOT NULL, "createdAt" date NOT NULL, "updatedAt" date NOT NULL);
CREATE TABLE "rateLimit" ("id" text NOT NULL PRIMARY KEY, "key" text NOT NULL UNIQUE, "count" integer NOT NULL, "lastRequest" bigint NOT NULL);
CREATE INDEX "session_userId_idx" ON "session" ("userId");
CREATE INDEX "account_userId_idx" ON "account" ("userId");
CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier");

-- What the app knows about a person. Moments are milliseconds, days are 'YYYY-MM-DD' challenge days.
CREATE TABLE person (
  id text NOT NULL PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  name text NOT NULL,
  lang text NOT NULL DEFAULT 'en',
  zone text NOT NULL,
  -- After travelling, the place left behind still counts until zone_until.
  zone_before text,
  zone_until integer,
  -- Daily reminder as local 'HH:MM', and the next moment to look at this person.
  remind_at text,
  remind_next integer
);
CREATE INDEX person_remind ON person (remind_next) WHERE remind_next IS NOT NULL;

CREATE TABLE journey (
  id text NOT NULL PRIMARY KEY,
  person_id text NOT NULL REFERENCES person (id) ON DELETE CASCADE,
  habit text NOT NULL,
  slug text NOT NULL UNIQUE,
  made_at integer NOT NULL
);
CREATE INDEX journey_person ON journey (person_id, made_at);

-- Attempts and streaks are always worked out from these dates, never stored.
CREATE TABLE day (
  journey_id text NOT NULL REFERENCES journey (id) ON DELETE CASCADE,
  date text NOT NULL,
  line text NOT NULL DEFAULT '',
  photo text,
  late integer NOT NULL DEFAULT 0,
  made_at integer NOT NULL,
  arrived_at integer NOT NULL,
  PRIMARY KEY (journey_id, date)
) WITHOUT ROWID;

CREATE TABLE missed (
  journey_id text NOT NULL REFERENCES journey (id) ON DELETE CASCADE,
  date text NOT NULL,
  PRIMARY KEY (journey_id, date)
) WITHOUT ROWID;

CREATE TABLE cheer (
  id text NOT NULL PRIMARY KEY,
  journey_id text NOT NULL REFERENCES journey (id) ON DELETE CASCADE,
  date text NOT NULL,
  person_id text REFERENCES person (id) ON DELETE SET NULL,
  name text NOT NULL,
  words text NOT NULL,
  made_at integer NOT NULL
);
CREATE INDEX cheer_day ON cheer (journey_id, date, made_at);

CREATE TABLE follow (
  person_id text NOT NULL REFERENCES person (id) ON DELETE CASCADE,
  journey_id text NOT NULL REFERENCES journey (id) ON DELETE CASCADE,
  made_at integer NOT NULL,
  PRIMARY KEY (person_id, journey_id)
) WITHOUT ROWID;

CREATE TABLE device (
  endpoint text NOT NULL PRIMARY KEY,
  person_id text NOT NULL REFERENCES person (id) ON DELETE CASCADE,
  p256dh text NOT NULL,
  auth text NOT NULL
);
CREATE INDEX device_person ON device (person_id);

-- How often something was done lately, for limits on codes and cheers.
CREATE TABLE tally (
  key text NOT NULL PRIMARY KEY,
  count integer NOT NULL,
  until integer NOT NULL
);
