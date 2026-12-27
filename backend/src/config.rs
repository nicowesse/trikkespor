//! Settings from environment variables. Secrets come from files, never from the variables themselves.

use std::net::SocketAddr;

use sqlx::postgres::PgConnectOptions;

use crate::Error;

/// Database name. Created by POSTGRES_DB in compose.yaml.
const DB_NAME: &str = "app";

/// BIND_ADDR, default 127.0.0.1:8080 (local only). compose.yaml sets 0.0.0.0:8080.
pub fn bind_addr() -> Result<SocketAddr, Error> {
    let raw = optional_from_env("BIND_ADDR").unwrap_or_else(|| "127.0.0.1:8080".into());
    raw.parse()
        .map_err(|e| format!("BIND_ADDR={raw:?} is not an address like 0.0.0.0:8080: {e}").into())
}

/// DB_HOST (default localhost), DB_PORT (default 5432), DB_USER and DB_PASSWORD_FILE (required).
pub fn db_options() -> Result<PgConnectOptions, Error> {
    let host = optional_from_env("DB_HOST").unwrap_or_else(|| "localhost".into());
    let port = match optional_from_env("DB_PORT") {
        Some(p) => p.parse().map_err(|e| format!("DB_PORT={p:?}: {e}"))?,
        None => 5432,
    };
    let user = required_from_env("DB_USER")?;
    let password_file = required_from_env("DB_PASSWORD_FILE")?;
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

fn required_from_env(name: &str) -> Result<String, Error> {
    optional_from_env(name).ok_or_else(|| format!("{name} is not set").into())
}
