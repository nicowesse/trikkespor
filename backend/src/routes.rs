//! HTTP routes. Everything lives under /api: Caddy forwards /api/* with the path unchanged.

use std::time::Duration;

use axum::{Json, Router, extract::State, http::StatusCode, routing::get};
use serde::Serialize;
use sqlx::PgPool;
use tower_http::{timeout::TimeoutLayer, trace::TraceLayer};

use crate::ingest;
use crate::sessions;

pub fn router(pool: PgPool) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .merge(ingest::router())
        .merge(sessions::router())
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            Duration::from_secs(10),
        ))
        .layer(TraceLayer::new_for_http())
        .with_state(pool)
}

#[derive(Serialize)]
struct Health {
    status: &'static str,
}

/// 200 if the API can reach the database, 503 if not.
async fn health(State(pool): State<PgPool>) -> (StatusCode, Json<Health>) {
    match sqlx::query("SELECT 1").execute(&pool).await {
        Ok(_) => (StatusCode::OK, Json(Health { status: "ok" })),
        Err(e) => {
            tracing::warn!("health: database check failed: {e}");
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(Health {
                    status: "unavailable",
                }),
            )
        }
    }
}
