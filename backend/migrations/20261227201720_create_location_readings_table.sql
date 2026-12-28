-- GPS readings (Sensor Logger's "location"). Optional fields may be missing, so they allow NULL.
CREATE TABLE location_readings (
    session_id          TEXT             NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    time                TIMESTAMPTZ      NOT NULL,
    latitude            DOUBLE PRECISION NOT NULL CHECK (latitude  BETWEEN -90  AND 90),
    longitude           DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    altitude            DOUBLE PRECISION,
    altitude_msl        DOUBLE PRECISION,   -- altitudeAboveMeanSeaLevel
    speed               DOUBLE PRECISION,
    bearing             DOUBLE PRECISION,
    horizontal_accuracy DOUBLE PRECISION,
    vertical_accuracy   DOUBLE PRECISION,
    speed_accuracy      DOUBLE PRECISION,
    bearing_accuracy    DOUBLE PRECISION,
    PRIMARY KEY (session_id, time)
);

SELECT create_hypertable('location_readings', by_range('time'));
