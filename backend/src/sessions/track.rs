use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::{PgPool, query_as};

#[derive(Serialize)]
pub(super) struct Track {
    pub(super) session_id: String,
    pub(super) segments: Vec<Segment>,
}

struct TrackRow {
    start: DateTime<Utc>,
    end: DateTime<Utc>,
    longitude: f64,
    latitude: f64,
    next_longitude: f64,
    next_latitude: f64,
    accel_rms: Option<f64>,
}

#[derive(Serialize)]
pub(super) struct Segment {
    pub(super) start_time: DateTime<Utc>,
    pub(super) end_time: DateTime<Utc>,
    pub(super) from: [f64; 2],
    pub(super) to: [f64; 2],
    pub(super) accel_rms: Option<f64>,
}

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
        SELECT p.time as "start!",
            p.next_time as "end!",
            p.longitude as "longitude!",
            p.latitude as "latitude!",
            p.next_longitude as "next_longitude!",
            p.next_latitude as "next_latitude!",
            a.accel_rms
        FROM points p
        CROSS JOIN LATERAL (
            SELECT sqrt(avg(1.0*x*x + 2.0*y*y)) AS accel_rms
            FROM app.motion_readings m
            WHERE m.session_id = $1
            AND m.sensor = 'accelerometer'
            AND m.time >= p.time AND m.time < p.next_time
        ) a
        WHERE p.next_time IS NOT NULL
        ORDER BY p.time
    "#,
        session_id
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
            accel_rms: r.accel_rms,
        }
    }
}
