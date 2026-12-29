use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::{PgPool, query};

use crate::ids::SessionId;

#[derive(Serialize)]
pub(super) struct Track {
    pub(super) session_id: SessionId,
    pub(super) segments: Vec<Segment>,
}

#[derive(Serialize)]
pub(super) struct Segment {
    pub(super) start_time: DateTime<Utc>,
    pub(super) end_time: DateTime<Utc>,
    pub(super) from: [f64; 2],
    pub(super) to: [f64; 2],
    pub(super) roughness: Option<f64>,
    pub(super) sideways_motion: Option<f64>,
    pub(super) forwards_motion: Option<f64>,
    pub(super) speed: Option<f64>,
}

/// We assume the phone is laid flat with the top pointing forward
/// Weight for the forward/backwards (y-axis) motion of the accelerometer
const FORWARD_WEIGHT: f64 = 2.0;
/// Weight for the sideways (x-axis) motion of the accelerometer
const SIDEWAYS_WEIGHT: f64 = 1.0;

pub(super) async fn segments(pool: &PgPool, session_id: &str) -> Result<Vec<Segment>, sqlx::Error> {
    query!(
        r#"
        WITH points AS (
            SELECT time, longitude, latitude, speed,
                LEAD(time)      OVER w AS next_time,
                LEAD(longitude) OVER w AS next_longitude,
                LEAD(latitude)  OVER w AS next_latitude
            FROM app.location_readings
            WHERE session_id = $1
            WINDOW w AS (ORDER BY time)
        )
        SELECT p.time AS "start!",
            p.next_time AS "end!",
            p.longitude AS "longitude!",
            p.latitude AS "latitude!",
            p.next_longitude AS "next_longitude!",
            p.next_latitude AS "next_latitude!",
            calculations.roughness,
            calculations.sideways_motion,
            calculations.forwards_motion,
            CASE WHEN p.speed >= 0 THEN p.speed END AS speed
        FROM points p
        CROSS JOIN LATERAL (
            SELECT sqrt(avg($3 * x * x + $2 * y * y)) AS roughness,
                avg(x) AS sideways_motion,
                avg(y) AS forwards_motion
            FROM app.motion_readings m
            WHERE m.session_id = $1
            AND m.sensor = 'accelerometer'
            AND m.time >= p.time AND m.time < p.next_time
        ) AS calculations
        WHERE p.next_time IS NOT NULL
        ORDER BY p.time
    "#,
        session_id,
        FORWARD_WEIGHT,
        SIDEWAYS_WEIGHT
    )
    .map(|r| Segment {
        start_time: r.start,
        end_time: r.end,
        from: [r.longitude, r.latitude],
        to: [r.next_longitude, r.next_latitude],
        roughness: r.roughness,
        sideways_motion: r.sideways_motion,
        forwards_motion: r.forwards_motion,
        speed: r.speed,
    })
    .fetch_all(pool)
    .await
}
