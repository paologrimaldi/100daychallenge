-- Which paper and language a version was printed in, and a mark of its contents,
-- so the app can tell when something changed after it was made.
ALTER TABLE book ADD COLUMN paper text NOT NULL DEFAULT 'letter';
ALTER TABLE book ADD COLUMN lang text NOT NULL DEFAULT 'en';
ALTER TABLE book ADD COLUMN mark text NOT NULL DEFAULT '';
