use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;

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
}

#[derive(Serialize)]
pub(super) struct SessionList {
    sessions: Vec<Summary>,
}

pub(super) async fn list(pool: &PgPool) -> Result<SessionList, sqlx::Error> {
    let sessions = sqlx::query_as!(
        Summary,
        r#"
            SELECT session_id, first_reading, last_reading, motion_count, location_count, other_count, label
            FROM app.sessions
            ORDER BY first_reading DESC
            LIMIT 100
        "#
    )
    .fetch_all(pool)
    .await?;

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
        Summary,
        "UPDATE app.sessions SET label = $2 WHERE session_id = $1
         RETURNING session_id, first_reading, last_reading,
                   motion_count, location_count, other_count, label",
        session_id,
        label
    )
    .fetch_optional(pool)
    .await
}
