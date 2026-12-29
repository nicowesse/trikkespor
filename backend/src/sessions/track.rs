use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::{PgPool, query_as};

use crate::ids::SessionId;

#[derive(Serialize)]
pub(super) struct Track {
    pub(super) session_id: SessionId,
    pub(super) segments: Vec<Segment>,
}

struct TrackRow {
    start: DateTime<Utc>,
    end: DateTime<Utc>,
    longitude: f64,
    latitude: f64,
    next_longitude: f64,
    next_latitude: f64,
    roughness: Option<f64>,
}

#[derive(Serialize)]
pub(super) struct Segment {
    pub(super) start_time: DateTime<Utc>,
    pub(super) end_time: DateTime<Utc>,
    pub(super) from: [f64; 2],
    pub(super) to: [f64; 2],
    pub(super) roughness: Option<f64>,
}

/// We assume the phone is laid flat with the top pointing forward
/// Weight for the forward/backwards (y-axis) motion of the accelerometer
const FORWARD_WEIGHT: f64 = 2.0;
/// Weight for the sideways (x-axis) motion of the accelerometer
const SIDEWAYS_WEIGHT: f64 = 1.0;

pub(super) async fn segments(pool: &PgPool, session_id: &str) -> Result<Vec<Segment>, sqlx::Error> {
    let rows = query_as!(
        TrackRow,
        r#"
        WITH points AS (
            SELECT time, longitude, latitude,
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
            a.roughness
        FROM points p
        CROSS JOIN LATERAL (
            SELECT sqrt(avg($3 * x * x + $2 * y * y)) AS roughness
            FROM app.motion_readings m
            WHERE m.session_id = $1
            AND m.sensor = 'accelerometer'
            AND m.time >= p.time AND m.time < p.next_time
        ) a
        WHERE p.next_time IS NOT NULL
        ORDER BY p.time
    "#,
        session_id,
        FORWARD_WEIGHT,
        SIDEWAYS_WEIGHT
    )
    .fetch_all(pool)
    .await?;

    Ok(rows.into_iter().map(Segment::from).collect())
}

impl From<TrackRow> for Segment {
    fn from(r: TrackRow) -> Self {
        Segment {
            start_time: r.start,
            end_time: r.end,
            from: [r.longitude, r.latitude],
            to: [r.next_longitude, r.next_latitude],
            roughness: r.roughness,
        }
    }
}
