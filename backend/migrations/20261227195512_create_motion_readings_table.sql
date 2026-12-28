-- All sensors that send x/y/z values. Other sensor names go to other_readings.
CREATE TABLE motion_readings (
    session_id  TEXT             NOT NULL REFERENCES sessions (session_id) ON DELETE CASCADE,
    sensor      TEXT             NOT NULL CHECK (sensor IN (
                    'accelerometer', 'gyroscope', 'magnetometer', 'gravity', 'totalacceleration',
                    'accelerometeruncalibrated', 'gyroscopeuncalibrated', 'magnetometeruncalibrated')),
    time        TIMESTAMPTZ      NOT NULL,
    x           DOUBLE PRECISION NOT NULL,
    y           DOUBLE PRECISION NOT NULL,
    z           DOUBLE PRECISION NOT NULL,
    accuracy    SMALLINT         CHECK (accuracy BETWEEN 0 AND 3),   -- Android only; NULL on iOS
    -- Includes time, as TimescaleDB requires. Insert with ON CONFLICT DO NOTHING: repeats are ignored
    PRIMARY KEY (session_id, sensor, time)
);

SELECT create_hypertable('motion_readings', by_range('time'));
