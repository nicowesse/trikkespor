-- The comfort score, stored the first time it is needed. comfort_version is COMFORT_VERSION from the
-- backend's comfort.rs; NULL or an older version means the score must be calculated again
ALTER TABLE app.sessions
    ADD COLUMN hard_jolts       INTEGER          CHECK (hard_jolts >= 0),
    ADD COLUMN measured_seconds DOUBLE PRECISION CHECK (measured_seconds >= 0),
    ADD COLUMN comfort_version  INTEGER,
    ADD CHECK (comfort_version IS NULL OR (hard_jolts IS NOT NULL AND measured_seconds IS NOT NULL));
