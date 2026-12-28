mod session;
mod track;

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::get,
};
use sqlx::PgPool;

use crate::{error::AppError, helpers::check_id};
use session::SessionList;
use track::Track;

pub fn router() -> Router<PgPool> {
    Router::new()
        .route("/api/sessions", get(list_sessions))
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
