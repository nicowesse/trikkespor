mod comfort;
mod session;
mod track;

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::{get, patch},
};
use sqlx::PgPool;

use crate::{error::AppError, helpers::clean_label, ids::SessionId};

use comfort::Comfort;
use session::{RenamePayload, SessionList, Summary};
use track::{Segment, Track};

pub fn router() -> Router<PgPool> {
    Router::new()
        .route("/api/sessions", get(list_sessions))
        .route("/api/sessions/{session_id}", patch(rename_session))
        .route("/api/sessions/{session_id}/track", get(session_track))
        .route("/api/sessions/{session_id}/comfort", get(session_comfort))
}

/// GET: /api/sessions
async fn list_sessions(State(pool): State<PgPool>) -> Result<Json<SessionList>, AppError> {
    Ok(Json(session::list(&pool).await?))
}

/// PATCH: /api/sessions/{session_id}
async fn rename_session(
    State(pool): State<PgPool>,
    Path(session_id): Path<SessionId>,
    Json(body): Json<RenamePayload>,
) -> Result<Json<Summary>, AppError> {
    let label = clean_label(body.label)?;

    session::rename(&pool, session_id.as_str(), label.as_deref())
        .await?
        .map(Json)
        .ok_or(AppError::NotFound)
}

/// GET: /api/sessions/{session_id}/track
async fn session_track(
    State(pool): State<PgPool>,
    Path(session_id): Path<SessionId>,
) -> Result<Json<Track>, AppError> {
    let segments = load_segments(&pool, &session_id).await?;

    Ok(Json(Track {
        session_id,
        segments,
    }))
}

/// GET: /api/sessions/{session_id}/comfort
async fn session_comfort(
    State(pool): State<PgPool>,
    Path(session_id): Path<SessionId>,
) -> Result<Json<Comfort>, AppError> {
    Ok(Json(comfort::score(
        &load_segments(&pool, &session_id).await?,
    )))
}

async fn load_segments(pool: &PgPool, session_id: &SessionId) -> Result<Vec<Segment>, AppError> {
    let segments = track::segments(pool, session_id.as_str()).await?;

    if segments.is_empty() && !session::exists(pool, session_id.as_str()).await? {
        return Err(AppError::NotFound);
    }
    Ok(segments)
}
