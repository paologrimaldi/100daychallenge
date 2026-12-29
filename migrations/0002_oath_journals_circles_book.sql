-- The oath: why, when in the day, and the smallest version that still counts.
ALTER TABLE journey ADD COLUMN reason text NOT NULL DEFAULT '';
ALTER TABLE journey ADD COLUMN moment text NOT NULL DEFAULT '';
ALTER TABLE journey ADD COLUMN minimum text NOT NULL DEFAULT '';
-- Written at the start, readable from day 50 of any attempt.
ALTER TABLE journey ADD COLUMN letter text NOT NULL DEFAULT '';
-- Whose invitation started this road, for the relay of torches.
ALTER TABLE journey ADD COLUMN lit_by text REFERENCES journey (id) ON DELETE SET NULL;
CREATE INDEX journey_lit_by ON journey (lit_by) WHERE lit_by IS NOT NULL;

-- 1 when the person agreed to be warned by email on the evening of a late day.
ALTER TABLE person ADD COLUMN mail_warning integer NOT NULL DEFAULT 0;

-- One for each gate. An attempt is known by its first day, because attempts are worked out from dates.
CREATE TABLE journal (
  journey_id text NOT NULL REFERENCES journey (id) ON DELETE CASCADE,
  first text NOT NULL,
  stage integer NOT NULL CHECK (stage BETWEEN 1 AND 10),
  words text NOT NULL DEFAULT '',
  -- How the stage felt. It sets the weather on that part of the road.
  mood text CHECK (mood IN ('hard', 'steady', 'strong')),
  -- Name of the recording in storage, and how long it is.
  voice text,
  seconds integer,
  shared integer NOT NULL DEFAULT 0,
  made_at integer NOT NULL,
  changed_at integer NOT NULL,
  PRIMARY KEY (journey_id, first, stage)
) WITHOUT ROWID;

-- Up to three people who heard the oath and sign the book. The token is their private link.
CREATE TABLE witness (
  id text NOT NULL PRIMARY KEY,
  journey_id text NOT NULL REFERENCES journey (id) ON DELETE CASCADE,
  name text NOT NULL,
  token text NOT NULL UNIQUE,
  words text NOT NULL DEFAULT '',
  signed_at integer,
  made_at integer NOT NULL
);
CREATE INDEX witness_journey ON witness (journey_id, made_at);

-- A cheer can be a short voice note: its name in storage.
ALTER TABLE cheer ADD COLUMN voice text;

-- A friend's call on a late day, once a day for each friend.
CREATE TABLE call (
  journey_id text NOT NULL REFERENCES journey (id) ON DELETE CASCADE,
  date text NOT NULL,
  person_id text NOT NULL REFERENCES person (id) ON DELETE CASCADE,
  made_at integer NOT NULL,
  PRIMARY KEY (journey_id, date, person_id)
) WITHOUT ROWID;

CREATE TABLE circle (
  id text NOT NULL PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  made_by text REFERENCES person (id) ON DELETE SET NULL,
  made_at integer NOT NULL
);
CREATE TABLE circle_member (
  circle_id text NOT NULL REFERENCES circle (id) ON DELETE CASCADE,
  person_id text NOT NULL REFERENCES person (id) ON DELETE CASCADE,
  made_at integer NOT NULL,
  PRIMARY KEY (circle_id, person_id)
) WITHOUT ROWID;
CREATE INDEX circle_member_person ON circle_member (person_id);

-- People an owner does not want to hear from, and what was reported.
CREATE TABLE block (
  journey_id text NOT NULL REFERENCES journey (id) ON DELETE CASCADE,
  person_id text NOT NULL REFERENCES person (id) ON DELETE CASCADE,
  made_at integer NOT NULL,
  PRIMARY KEY (journey_id, person_id)
) WITHOUT ROWID;
CREATE TABLE report (
  id text NOT NULL PRIMARY KEY,
  person_id text REFERENCES person (id) ON DELETE SET NULL,
  about text NOT NULL,
  words text NOT NULL DEFAULT '',
  made_at integer NOT NULL
);

-- Finished books. Correcting a line or a late signature makes a new version.
CREATE TABLE book (
  id text NOT NULL PRIMARY KEY,
  journey_id text NOT NULL REFERENCES journey (id) ON DELETE CASCADE,
  first text NOT NULL,
  version integer NOT NULL,
  state text NOT NULL CHECK (state IN ('waiting', 'making', 'ready', 'failed')),
  file text,
  pages integer,
  bytes integer,
  made_at integer NOT NULL,
  UNIQUE (journey_id, first, version)
);
