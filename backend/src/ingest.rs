//! Sensor Logger ingest: `POST /api/ingest`.
//!
//! - `wire`: the JSON as the app sends it
//! - `map`:  one reading -> one row, with checks

mod map;
mod store;
mod wire;

use axum::{Json, Router, extract::State, http::StatusCode, routing};
use sqlx::PgPool;

use std::collections::BTreeMap;

use map::Skipped;

use crate::{error::AppError, ingest::map::sort_readings};
use wire::DataPayload;

pub fn router() -> Router<PgPool> {
    Router::new().route("/api/ingest", routing::post(ingest))
}

// POST: /api/ingest
async fn ingest(
    State(pool): State<PgPool>,
    Json(payload): Json<DataPayload>,
) -> Result<StatusCode, AppError> {
    check_id(&payload.session_id, "session_id must be 1-64 characters")?;
    check_id(&payload.device_id, "device_id must be 1-64 characters")?;

    let sorted_readings = sort_readings(&payload);
    log_skipped(&payload.session_id, &sorted_readings.skipped);

    let saved = store::save(&pool, &payload, &sorted_readings).await?;

    tracing::debug!(session_id = %payload.session_id, message_id = payload.message_id, motion = saved.motion, location = saved.location, other = saved.other, "stored push");

    Ok(StatusCode::OK)
}

fn check_id(value: &str, what: &'static str) -> Result<(), AppError> {
    let n = value.chars().count();
    if !(1..=64).contains(&n) {
        return Err(AppError::BadRequest(what));
    }
    Ok(())
}

/// One log line per push for what was skipped: invalid readings at `warn`, ignored ones at `debug`.
fn log_skipped(session_id: &str, skipped: &[Skipped]) {
    let (ignored, invalid): (Vec<&Skipped>, Vec<&Skipped>) =
        skipped.iter().partition(|s| s.error.is_ignored());

    if let Some(first) = invalid.first() {
        tracing::warn!(
            session_id,
            count = invalid.len(),
            sensors = ?count_by_sensor(&invalid),
            first = %first.error,
            "skipped invalid readings"
        );
    }

    if !ignored.is_empty() {
        tracing::debug!(
            session_id,
            count = ignored.len(),
            sensors = ?count_by_sensor(&ignored),
            "ignored readings"
        );
    }
}

/// How many skipped readings per sensor, sorted by name.
fn count_by_sensor<'a>(skipped: &[&'a Skipped]) -> BTreeMap<&'a str, usize> {
    let mut counts = BTreeMap::new();
    for s in skipped {
        *counts.entry(s.sensor.as_str()).or_insert(0) += 1;
    }
    counts
}
