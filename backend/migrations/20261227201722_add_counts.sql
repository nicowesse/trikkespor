ALTER TABLE sessions
    ADD COLUMN motion_count     BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN location_count   BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN other_count      BIGINT NOT NULL DEFAULT 0;

UPDATE sessions SET
    motion_count   = (SELECT count(*) FROM motion_readings   r WHERE r.session_id = sessions.session_id),
    location_count = (SELECT count(*) FROM location_readings r WHERE r.session_id = sessions.session_id),
    other_count    = (SELECT count(*) FROM other_readings    r WHERE r.session_id = sessions.session_id);
