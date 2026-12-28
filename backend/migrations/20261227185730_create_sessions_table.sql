-- One row per Sensor Logger recording. sessionId and deviceId arrive as strings.
CREATE TABLE sessions (
    session_id     TEXT        PRIMARY KEY CHECK (length(session_id) BETWEEN 1 AND 64),
    device_id      TEXT        NOT NULL    CHECK (length(device_id)  BETWEEN 1 AND 64),
    first_reading  TIMESTAMPTZ NOT NULL,                -- earliest reading time in the data
    last_reading   TIMESTAMPTZ NOT NULL,                -- latest reading time; updated on every push
    received_at    TIMESTAMPTZ NOT NULL DEFAULT now(),  -- when the server first heard of the session
    label          TEXT        CHECK (length(label) <= 200),
    CHECK (last_reading >= first_reading)
);

-- "Sessions from this phone, newest first"
CREATE INDEX sessions_device_idx ON sessions (device_id, first_reading DESC);
