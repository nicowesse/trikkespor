//! Settings from environment variables. Secrets come from files, never from the variables themselves.
//!
//! Debug builds (`cargo run`) also read `backend/.env` and fill in DB_USER and DB_PASSWORD_FILE
//! from the command's role. Release builds (the Docker image) need every variable set explicitly.

use std::net::SocketAddr;

use sqlx::postgres::PgConnectOptions;

use crate::Error;

/// Database name. Created by POSTGRES_DB in compose.yaml.
const DB_NAME: &str = "app";

/// Which database role a command connects as.
#[derive(Clone, Copy)]
pub enum Role {
    /// `serve`: reads and writes rows
    App,
    /// `migrate`: changes the schema
    Migrator,
}

impl Role {
    fn dev_user(self) -> &'static str {
        match self {
            Role::App => "app_rw",
            Role::Migrator => "migrator",
        }
    }

    fn dev_password_file(self) -> String {
        let file = match self {
            Role::App => "db_app_password.txt",
            Role::Migrator => "db_migrator_password.txt",
        };
        // Absolute, so `cargo run` works from any folder
        format!("{}/../secrets/{file}", env!("CARGO_MANIFEST_DIR"))
    }
}

/// Debug builds only: loads `backend/.env` without overriding variables that are already set.
pub fn load_dev_env() {
    if cfg!(debug_assertions) {
        let _ = dotenvy::from_path(concat!(env!("CARGO_MANIFEST_DIR"), "/.env"));
    }
}

/// BIND_ADDR, default 127.0.0.1:8080 (local only). compose.yaml sets 0.0.0.0:8080.
pub fn bind_addr() -> Result<SocketAddr, Error> {
    let raw = optional_from_env("BIND_ADDR").unwrap_or_else(|| "127.0.0.1:8080".into());
    raw.parse()
        .map_err(|e| format!("BIND_ADDR={raw:?} is not an address like 0.0.0.0:8080: {e}").into())
}

/// DB_HOST (default localhost), DB_PORT (default 5432), DB_USER and DB_PASSWORD_FILE
/// (required in release builds; in debug builds they default to the role's user and secret file).
pub fn db_options(role: Role) -> Result<PgConnectOptions, Error> {
    let host = optional_from_env("DB_HOST").unwrap_or_else(|| "localhost".into());
    let port = match optional_from_env("DB_PORT") {
        Some(p) => p.parse().map_err(|e| format!("DB_PORT={p:?}: {e}"))?,
        None => 5432,
    };
    let user = required_or_dev_default("DB_USER", || role.dev_user().into())?;
    let password_file = required_or_dev_default("DB_PASSWORD_FILE", || role.dev_password_file())?;
    tracing::info!("database: {user}@{host}:{port}/{DB_NAME}");
    let password = std::fs::read_to_string(&password_file)
        .map_err(|e| format!("cannot read DB_PASSWORD_FILE {password_file}: {e}"))?;
    let password = password.trim();
    if password.is_empty() {
        return Err(format!("DB_PASSWORD_FILE {password_file} is empty").into());
    }

    // Never log these options: their Debug output contains the password.
    Ok(PgConnectOptions::new_without_pgpass()
        .host(&host)
        .port(port)
        .username(&user)
        .password(password)
        .database(DB_NAME)
        .application_name("trikkespor-api"))
}

fn optional_from_env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.trim().is_empty())
}

fn required_or_dev_default(
    name: &str,
    dev_default: impl FnOnce() -> String,
) -> Result<String, Error> {
    match optional_from_env(name) {
        Some(v) => Ok(v),
        None if cfg!(debug_assertions) => Ok(dev_default()),
        None => Err(format!("{name} is not set").into()),
    }
}
