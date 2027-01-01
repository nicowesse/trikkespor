use chrono::{DateTime, Utc};
use sqlx::{PgConnection, PgPool};

use super::map::{LocationRow, MotionRow, OtherRow, SortedReadings};
use super::wire::DataPayload;

#[derive(Debug, Default)]
pub(super) struct Saved {
    pub(super) motion: u64,
    pub(super) location: u64,
    pub(super) other: u64,
}

const MAX_ATTEMPTS: u32 = 3;

/// Two pushes can deadlock when the first reading of a new chunk arrives: creating the chunk locks
/// `sessions`, because of the foreign key. Postgres rolls one of them back, so it is safe to retry.
pub(super) async fn save(
    pool: &PgPool,
    push: &DataPayload,
    sorted: &SortedReadings,
) -> Result<Saved, sqlx::Error> {
    let mut attempt = 1;
    loop {
        match save_once(pool, push, sorted).await {
            Err(error) if is_deadlock(&error) && attempt < MAX_ATTEMPTS => {
                tracing::warn!(attempt, "deadlock while saving a push, retrying");
                attempt += 1;
            }
            result => return result,
        }
    }
}

fn is_deadlock(error: &sqlx::Error) -> bool {
    error
        .as_database_error()
        .and_then(|e| e.code())
        .is_some_and(|code| code == "40P01")
}

async fn save_once(
    pool: &PgPool,
    push: &DataPayload,
    sorted: &SortedReadings,
) -> Result<Saved, sqlx::Error> {
    let Some((start, end)) = sorted.time_range() else {
        return Ok(Saved::default());
    };

    let mut tx = pool.begin().await?;

    sqlx::query!(
        "INSERT INTO app.sessions (session_id, device_id, first_reading, last_reading)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (session_id) DO UPDATE SET
            first_reading = LEAST(sessions.first_reading, EXCLUDED.first_reading),
            last_reading = GREATEST(sessions.last_reading, EXCLUDED.last_reading)",
        push.session_id.as_str(),
        push.device_id.as_str(),
        start,
        end
    )
    .execute(&mut *tx)
    .await?;

    let motion = insert_motion(&mut tx, push.session_id.as_str(), &sorted.motion).await?;
    let location = insert_location(&mut tx, push.session_id.as_str(), &sorted.location).await?;
    let other = insert_other(&mut tx, push.session_id.as_str(), &sorted.other).await?;

    if (motion + location + other) > 0 {
        sqlx::query!(
            "
            UPDATE app.sessions
            SET motion_count   = motion_count + $2,
                location_count = location_count + $3,
                other_count    = other_count + $4,
                comfort_version = CASE WHEN $2 + $3 = 0 THEN comfort_version END
            WHERE session_id = $1
        ",
            push.session_id.as_str(),
            motion as i64,
            location as i64,
            other as i64
        )
        .execute(&mut *tx)
        .await?;
    }

    if let Some(label) = sorted.label() {
        set_label(&mut tx, push.session_id.as_str(), &label).await?;
    }

    tx.commit().await?;

    Ok(Saved {
        motion,
        location,
        other,
    })
}

async fn insert_motion(
    conn: &mut PgConnection,
    session_id: &str,
    rows: &[MotionRow],
) -> Result<u64, sqlx::Error> {
    if rows.is_empty() {
        return Ok(0);
    }

    // We build vectors for each column coming in. Then we can dump everything into the database using UNNEST
    let sensors: Vec<&str> = rows.iter().map(|r| r.sensor.as_str()).collect();
    let times: Vec<DateTime<Utc>> = rows.iter().map(|r| r.time).collect();
    let xs: Vec<f64> = rows.iter().map(|r| r.x).collect();
    let ys: Vec<f64> = rows.iter().map(|r| r.y).collect();
    let zs: Vec<f64> = rows.iter().map(|r| r.z).collect();
    let accuracies: Vec<Option<i16>> = rows.iter().map(|r| r.accuracy).collect();

    let result = sqlx::query!(
        "INSERT INTO app.motion_readings (session_id, sensor, time, x, y, z, accuracy)
         SELECT $1::text, * FROM UNNEST(
             $2::text[], $3::timestamptz[], $4::float8[], $5::float8[], $6::float8[], $7::int2[]
         )
         ON CONFLICT DO NOTHING",
        session_id,
        &sensors as &[&str],
        &times,
        &xs,
        &ys,
        &zs,
        &accuracies as &[Option<i16>],
    )
    .execute(&mut *conn)
    .await?;

    Ok(result.rows_affected())
}

async fn insert_location(
    conn: &mut PgConnection,
    session_id: &str,
    rows: &[LocationRow],
) -> Result<u64, sqlx::Error> {
    if rows.is_empty() {
        return Ok(0);
    }

    let collect_nullable_column = |field: fn(&LocationRow) -> Option<f64>| -> Vec<Option<f64>> {
        rows.iter().map(field).collect()
    };

    // We build vectors for each column coming in. Then we can dump everything into the database using UNNEST
    let times: Vec<DateTime<Utc>> = rows.iter().map(|r| r.time).collect(); // We have to use the raw code version, since the columns are not nullable
    let latitudes: Vec<f64> = rows.iter().map(|r| r.latitude).collect();
    let longitudes: Vec<f64> = rows.iter().map(|r| r.longitude).collect();
    let altitudes = collect_nullable_column(|r| r.altitude); // We use a helper to extract the column data
    let altitudes_msl = collect_nullable_column(|r| r.altitude_msl);
    let speeds = collect_nullable_column(|r| r.speed);
    let bearings = collect_nullable_column(|r| r.bearing);
    let horizontal_accuracies = collect_nullable_column(|r| r.horizontal_accuracy);
    let vertical_accuracies = collect_nullable_column(|r| r.vertical_accuracy);
    let speed_accuracies = collect_nullable_column(|r| r.speed_accuracy);
    let bearing_accuracies = collect_nullable_column(|r| r.bearing_accuracy);

    let result = sqlx::query!(
        "INSERT INTO app.location_readings (
             session_id, time, latitude, longitude, altitude, altitude_msl, speed, bearing,
             horizontal_accuracy, vertical_accuracy, speed_accuracy, bearing_accuracy
         )
         SELECT $1::text, * FROM UNNEST(
             $2::timestamptz[], $3::float8[], $4::float8[], $5::float8[], $6::float8[],
             $7::float8[], $8::float8[], $9::float8[], $10::float8[], $11::float8[], $12::float8[]
         )
         ON CONFLICT DO NOTHING",
        session_id,
        &times,
        &latitudes,
        &longitudes,
        &altitudes as &[Option<f64>],
        &altitudes_msl as &[Option<f64>],
        &speeds as &[Option<f64>],
        &bearings as &[Option<f64>],
        &horizontal_accuracies as &[Option<f64>],
        &vertical_accuracies as &[Option<f64>],
        &speed_accuracies as &[Option<f64>],
        &bearing_accuracies as &[Option<f64>],
    )
    .execute(&mut *conn)
    .await?;

    Ok(result.rows_affected())
}

async fn insert_other(
    conn: &mut PgConnection,
    session_id: &str,
    rows: &[OtherRow],
) -> Result<u64, sqlx::Error> {
    if rows.is_empty() {
        return Ok(0);
    }

    // We build vectors for each column coming in. Then we can dump everything into the database using UNNEST
    let sensors: Vec<&str> = rows.iter().map(|r| r.sensor.as_str()).collect();
    let times: Vec<DateTime<Utc>> = rows.iter().map(|r| r.time).collect();
    let datas: Vec<serde_json::Value> = rows.iter().map(|r| r.data.clone()).collect();

    let result = sqlx::query!(
        "INSERT INTO app.other_readings (
             session_id, sensor, time, data
         )
         SELECT $1::text, * FROM UNNEST(
             $2::text[], $3::timestamptz[], $4::jsonb[]
         )
         ON CONFLICT DO NOTHING",
        session_id,
        &sensors as &[&str],
        &times,
        &datas
    )
    .execute(&mut *conn)
    .await?;

    Ok(result.rows_affected())
}

async fn set_label(
    conn: &mut PgConnection,
    session_id: &str,
    label: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "UPDATE app.sessions SET label = COALESCE(label, $2) WHERE session_id = $1",
        session_id,
        label
    )
    .execute(&mut *conn)
    .await?;

    Ok(())
}
