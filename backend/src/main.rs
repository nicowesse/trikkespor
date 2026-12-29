//! Trikkespor API.
//!
//! One binary, three commands (see compose.yaml):
//!   api serve        HTTP API, connects as app_rw (the default)
//!   api migrate      applies migrations/ as migrator, then exits
//!   api healthcheck  asks the local server for /api/health; exit code 0 = healthy

mod config;
mod db;
mod error;
mod healthcheck;
mod helpers;
mod ids;
mod ingest;
mod routes;
mod sessions;

use std::process::ExitCode;

use tracing_subscriber::EnvFilter;

pub type Error = Box<dyn std::error::Error + Send + Sync>;

#[tokio::main]
async fn main() -> ExitCode {
    config::load_dev_env(); // debug builds only
    let command = std::env::args().nth(1);

    // healthcheck runs every 10 s: keep it quiet and skip logging setup
    if command.as_deref() == Some("healthcheck") {
        return healthcheck::run().await;
    }

    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .init();

    let result = match command.as_deref() {
        None | Some("serve") => serve().await,
        Some("migrate") => migrate().await,
        Some(other) => {
            eprintln!("unknown command: {other} (expected serve, migrate or healthcheck)");
            return ExitCode::from(2);
        }
    };

    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            tracing::error!("{e}");
            ExitCode::FAILURE
        }
    }
}

async fn serve() -> Result<(), Error> {
    let bind_addr = config::bind_addr()?;
    let pool = db::connect(config::db_options(config::Role::App)?, 10).await?;

    let listener = tokio::net::TcpListener::bind(bind_addr).await?;
    tracing::info!("listening on {bind_addr}");

    axum::serve(listener, routes::router(pool))
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    tracing::info!("stopped");
    Ok(())
}

async fn migrate() -> Result<(), Error> {
    let pool = db::connect(config::db_options(config::Role::Migrator)?, 1).await?;
    // Embeds migrations/ at compile time. sqlx records what has run, so repeating is safe.
    sqlx::migrate!().run(&pool).await?;
    tracing::info!("migrations up to date");
    Ok(())
}

/// Resolves on Ctrl+C or SIGTERM (what "docker stop" sends).
async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut s) => {
                s.recv().await;
            }
            Err(_) => std::future::pending().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }
    tracing::info!("shutting down");
}
