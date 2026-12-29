mod comfort;
mod session;
mod track;

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, patch},
};
use serde::Deserialize;
use sqlx::PgPool;

use crate::{error::AppError, helpers::clean_label, ids::SessionId};

use comfort::Comfort;
use session::{Change, SessionList, Summary, UpdatePayload};
use track::Track;

pub fn router() -> Router<PgPool> {
    Router::new()
        .route("/api/sessions", get(list_sessions))
        .route(
            "/api/sessions/{session_id}",
            patch(update_session).delete(delete_session),
        )
        .route("/api/sessions/{session_id}/track", get(session_track))
        .route("/api/sessions/{session_id}/comfort", get(session_comfort))
}

#[derive(Deserialize)]
struct ListQuery {
    #[serde(default)]
    hidden: bool,
}

/// GET: /api/sessions
async fn list_sessions(
    State(pool): State<PgPool>,
    Query(query): Query<ListQuery>,
) -> Result<Json<SessionList>, AppError> {
    Ok(Json(session::list(&pool, query.hidden).await?))
}

/// PATCH: /api/sessions/{session_id}
async fn update_session(
    State(pool): State<PgPool>,
    Path(session_id): Path<SessionId>,
    Json(body): Json<UpdatePayload>,
) -> Result<Json<Summary>, AppError> {
    let label = match body.label {
        Change::Keep => Change::Keep,
        Change::Set(label) => Change::Set(clean_label(label)?),
    };

    session::update(&pool, session_id.as_str(), label, body.hidden)
        .await?
        .map(Json)
        .ok_or(AppError::NotFound)
}

async fn delete_session(
    State(pool): State<PgPool>,
    Path(session_id): Path<SessionId>,
) -> Result<StatusCode, AppError> {
    if session::delete_hidden(&pool, session_id.as_str()).await? {
        return Ok(StatusCode::NO_CONTENT);
    }

    if session::exists(&pool, session_id.as_str()).await? {
        return Err(AppError::Conflict("hide the session before deleting it"));
    }

    Err(AppError::NotFound)
}

/// GET: /api/sessions/{session_id}/track
async fn session_track(
    State(pool): State<PgPool>,
    Path(session_id): Path<SessionId>,
) -> Result<Json<Track>, AppError> {
    let segments = track::segments(&pool, session_id.as_str()).await?;

    if segments.is_empty() && !session::exists(&pool, session_id.as_str()).await? {
        return Err(AppError::NotFound);
    }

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
    comfort::load(&pool, session_id.as_str())
        .await?
        .map(Json)
        .ok_or(AppError::NotFound)
}
