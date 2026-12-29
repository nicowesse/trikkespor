mod session;
mod track;

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::{get, patch},
};
use sqlx::PgPool;

use crate::{
    error::AppError,
    helpers::{check_id, clean_label},
};
use session::{RenamePayload, SessionList, Summary};
use track::Track;

pub fn router() -> Router<PgPool> {
    Router::new()
        .route("/api/sessions", get(list_sessions))
        .route("/api/sessions/{session_id}", patch(rename_session))
        .route("/api/sessions/{session_id}/track", get(session_track))
}

// GET: /api/sessions/{session_id}/track
async fn session_track(
    State(pool): State<PgPool>,
    Path(session_id): Path<String>,
) -> Result<Json<Track>, AppError> {
    check_id(&session_id, "session_id must be 1-64 characters")?;

    let segments = track::segments(&pool, &session_id).await?;

    if segments.is_empty() && !session::exists(&pool, &session_id).await? {
        return Err(AppError::NotFound);
    }

    Ok(Json(Track {
        session_id,
        segments,
    }))
}

// GET: /api/sessions
async fn list_sessions(State(pool): State<PgPool>) -> Result<Json<SessionList>, AppError> {
    Ok(Json(session::list(&pool).await?))
}

// PATCH: /api/sessions/{session_id}
async fn rename_session(
    State(pool): State<PgPool>,
    Path(session_id): Path<String>,
    Json(body): Json<RenamePayload>,
) -> Result<Json<Summary>, AppError> {
    check_id(&session_id, "session_id must be 1-64 characters")?;

    let label = clean_label(body.label)?;

    session::rename(&pool, &session_id, label.as_deref())
        .await?
        .map(Json)
        .ok_or(AppError::NotFound)
}
