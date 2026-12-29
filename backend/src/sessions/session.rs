use chrono::{DateTime, Utc};
use serde::{Deserialize, Deserializer, Serialize};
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

pub(super) async fn list(pool: &PgPool, hidden: bool) -> Result<SessionList, sqlx::Error> {
    let sessions = sqlx::query_as!(
        SummaryRow,
        r#"
            SELECT session_id, first_reading, last_reading, motion_count, location_count, other_count, label,
                hard_jolts, measured_seconds, comfort_version
            FROM app.sessions
            WHERE (hidden_at IS NOT NULL) = $1
            ORDER BY first_reading DESC
            LIMIT 100
        "#,
        hidden
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(Summary::from)
    .collect();

    Ok(SessionList { sessions })
}

/// A field in a PATCH body: left out (`Keep`), or sent (`Set`), where null clears it
#[derive(Debug, Default, PartialEq)]
pub(super) enum Change<T> {
    #[default]
    Keep,
    Set(Option<T>),
}

impl<'de, T: Deserialize<'de>> Deserialize<'de> for Change<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Option::deserialize(deserializer).map(Change::Set)
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct UpdatePayload {
    #[serde(default)]
    pub(super) label: Change<String>,
    pub(super) hidden: Option<bool>,
}

pub(super) async fn update(
    pool: &PgPool,
    session_id: &str,
    label: Change<String>,
    hidden: Option<bool>,
) -> Result<Option<Summary>, sqlx::Error> {
    let (set_label, label) = match label {
        Change::Keep => (false, None),
        Change::Set(label) => (true, label),
    };

    sqlx::query_as!(
        SummaryRow,
        "UPDATE app.sessions SET
             label = CASE WHEN $2 THEN $3 ELSE label END,
             hidden_at = CASE WHEN $4::bool IS NULL THEN hidden_at
                              WHEN $4 THEN COALESCE(hidden_at, now()) END
         WHERE session_id = $1
         RETURNING session_id, first_reading, last_reading,
                   motion_count, location_count, other_count, label,
                   hard_jolts, measured_seconds, comfort_version",
        session_id,
        set_label,
        label,
        hidden
    )
    .fetch_optional(pool)
    .await
    .map(|row| row.map(Summary::from))
}

pub(super) async fn delete_hidden(pool: &PgPool, session_id: &str) -> Result<bool, sqlx::Error> {
    let result = sqlx::query!(
        "DELETE FROM app.sessions WHERE session_id = $1 AND hidden_at IS NOT NULL",
        session_id
    )
    .execute(pool)
    .await?;

    Ok(result.rows_affected() > 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_label_is_not_the_same_as_null() {
        for (json, expected) in [
            (r#"{"hidden": true}"#, Change::Keep),
            (r#"{"label": null}"#, Change::Set(None)),
            (r#"{"label": "17"}"#, Change::Set(Some("17".to_owned()))),
        ] {
            let payload: UpdatePayload = serde_json::from_str(json).expect("valid payload");

            assert_eq!(payload.label, expected, "{json}");
        }
    }
}
