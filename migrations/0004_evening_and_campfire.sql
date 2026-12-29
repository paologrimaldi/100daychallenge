-- Everyone is looked at in the evening, not only people with a daily reminder,
-- because friends are told when a flame is going out. People without a next
-- moment are found through this index and given one.
DROP INDEX person_remind;
CREATE INDEX person_remind ON person (remind_next);

-- Days walked by people who have left the circle. Its total never goes down.
ALTER TABLE circle ADD COLUMN kept integer NOT NULL DEFAULT 0;
