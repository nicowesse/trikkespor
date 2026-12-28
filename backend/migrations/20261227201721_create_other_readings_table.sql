-- Every sensor without its own table (barometer, battery, orientation, ...), so no data is lost.
-- The column is "data", not "values": VALUES is a reserved word in SQL.
CREATE TABLE other_readings (
    session_id  TEXT        NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    sensor      TEXT        NOT NULL CHECK (length(sensor) BETWEEN 1 AND 64),
    time        TIMESTAMPTZ NOT NULL,
    data        JSONB       NOT NULL CHECK (jsonb_typeof(data) = 'object'),
    PRIMARY KEY (session_id, sensor, time)
);

SELECT create_hypertable('other_readings', by_range('time'));
