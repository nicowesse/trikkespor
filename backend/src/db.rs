//! Database pool, with retries: after a host reboot the database may not be up yet.

use std::time::Duration;

use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};

use crate::Error;

const ATTEMPTS: u32 = 30;

pub async fn connect(options: PgConnectOptions, max_connections: u32) -> Result<PgPool, Error> {
    let pool_options = PgPoolOptions::new()
        .max_connections(max_connections)
        .acquire_timeout(Duration::from_secs(5));

    let mut delay = Duration::from_millis(500);
    for attempt in 1..=ATTEMPTS {
        match pool_options.clone().connect_with(options.clone()).await {
            Ok(pool) => return Ok(pool),
            Err(e) if attempt < ATTEMPTS => {
                tracing::warn!("database not reachable (attempt {attempt}/{ATTEMPTS}): {e}");
                tokio::time::sleep(delay).await;
                delay = (delay * 2).min(Duration::from_secs(5));
            }
            Err(e) => {
                return Err(
                    format!("database not reachable after {ATTEMPTS} attempts: {e}").into(),
                );
            }
        }
    }
    unreachable!("the loop returns on its last attempt")
}
