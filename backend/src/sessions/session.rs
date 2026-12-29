use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;

use super::comfort::{Comfort, StoredComfort};

pub(super) async fn exists(pool: &PgPool, session_id: &str) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query_scalar!(
        r#"SELECT 1 AS "found!" FROM app.sessions WHERE session_id = $1"#,
        session_id
    )
    .fetch_optional(pool)
    .await?
    .is_some())
}

#[derive(Serialize)]
pub(super) struct Summary {
    session_id: String,
    first_reading: DateTime<Utc>,
    last_reading: DateTime<Utc>,
    motion_count: i64,
    location_count: i64,
    other_count: i64,
    label: Option<String>,
    /// `None` until it is calculated by `GET /api/sessions/{session_id}/comfort`
    comfort: Option<Comfort>,
}

struct SummaryRow {
    session_id: String,
    first_reading: DateTime<Utc>,
    last_reading: DateTime<Utc>,
    motion_count: i64,
    location_count: i64,
    other_count: i64,
    label: Option<String>,
    hard_jolts: Option<i32>,
    measured_seconds: Option<f64>,
    comfort_version: Option<i32>,
}

impl From<SummaryRow> for Summary {
    fn from(row: SummaryRow) -> Self {
        let comfort = StoredComfort {
            hard_jolts: row.hard_jolts,
            measured_seconds: row.measured_seconds,
            comfort_version: row.comfort_version,
        };
        Summary {
            session_id: row.session_id,
            first_reading: row.first_reading,
            last_reading: row.last_reading,
            motion_count: row.motion_count,
            location_count: row.location_count,
            other_count: row.other_count,
            label: row.label,
            comfort: comfort.current(),
        }
    }
}

#[derive(Serialize)]
pub(super) struct SessionList {
    sessions: Vec<Summary>,
}

pub(super) async fn list(pool: &PgPool) -> Result<SessionList, sqlx::Error> {
    let sessions = sqlx::query_as!(
        SummaryRow,
        r#"
            SELECT session_id, first_reading, last_reading, motion_count, location_count, other_count, label,
                hard_jolts, measured_seconds, comfort_version
            FROM app.sessions
            ORDER BY first_reading DESC
            LIMIT 100
        "#
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(Summary::from)
    .collect();

    Ok(SessionList { sessions })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct RenamePayload {
    pub(super) label: Option<String>,
}

pub(super) async fn rename(
    pool: &PgPool,
    session_id: &str,
    label: Option<&str>,
) -> Result<Option<Summary>, sqlx::Error> {
    sqlx::query_as!(
        SummaryRow,
        "UPDATE app.sessions SET label = $2 WHERE session_id = $1
         RETURNING session_id, first_reading, last_reading,
                   motion_count, location_count, other_count, label,
                   hard_jolts, measured_seconds, comfort_version",
        session_id,
        label
    )
    .fetch_optional(pool)
    .await
    .map(|row| row.map(Summary::from))
}
