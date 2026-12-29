use chrono::{DateTime, TimeDelta, Utc};
use serde::Serialize;
use sqlx::PgPool;
use tokio::sync::Semaphore;

use super::track::{self, Segment};

/// Increase this when a change here or in the track query changes the score: stored scores with
/// another version are calculated again
const COMFORT_VERSION: i32 = 1;
/// Calculating is slow, so it must not take every database connection from ingest
static CALCULATIONS: Semaphore = Semaphore::const_new(2);

/// In m/s³. Tuned on one tram ride: raise it if too many jolts are counted
const HARD_JOLT: f64 = 0.8;
/// Peaks closer together than this belong to the same jolt
const SAME_JOLT: TimeDelta = TimeDelta::seconds(3);

#[derive(Debug, PartialEq, Serialize)]
pub(super) struct Comfort {
    hard_jolts: i32,
    /// `None` when the ride has no motion data
    per_10_min: Option<f64>,
}

/// The comfort columns of `app.sessions`
pub(super) struct StoredComfort {
    pub(super) hard_jolts: Option<i32>,
    pub(super) measured_seconds: Option<f64>,
    pub(super) comfort_version: Option<i32>,
}

impl StoredComfort {
    /// `None` when the score has to be calculated (again)
    pub(super) fn current(&self) -> Option<Comfort> {
        if self.comfort_version != Some(COMFORT_VERSION) {
            return None;
        }
        Some(Comfort::from(Score {
            hard_jolts: self.hard_jolts?,
            measured_seconds: self.measured_seconds?,
        }))
    }
}

struct Score {
    hard_jolts: i32,
    measured_seconds: f64,
}

impl From<Score> for Comfort {
    fn from(score: Score) -> Self {
        let minutes = score.measured_seconds / 60.0;
        Comfort {
            hard_jolts: score.hard_jolts,
            per_10_min: (minutes > 0.0).then(|| f64::from(score.hard_jolts) / minutes * 10.0),
        }
    }
}

/// The stored score, or a new one that is stored for next time. `None` if the session doesn't exist
pub(super) async fn load(pool: &PgPool, session_id: &str) -> Result<Option<Comfort>, sqlx::Error> {
    let _permit = CALCULATIONS
        .acquire()
        .await
        .expect("the semaphore is never closed");

    let Some(session) = sqlx::query!(
        "SELECT motion_count, location_count, hard_jolts, measured_seconds, comfort_version
         FROM app.sessions WHERE session_id = $1",
        session_id
    )
    .fetch_optional(pool)
    .await?
    else {
        return Ok(None);
    };

    let stored = StoredComfort {
        hard_jolts: session.hard_jolts,
        measured_seconds: session.measured_seconds,
        comfort_version: session.comfort_version,
    };

    // If the fetched comfort (StoredComfort) is valid (comfort_version = COMFORT_VERSION)
    if let Some(comfort) = stored.current() {
        return Ok(Some(comfort));
    }

    // If its not valid (old comfort_version, never calculated, or is cleared by new readings), calculate it using the score()-method
    let score = score(&track::segments(pool, session_id).await?);

    // If a push arrived in the meantime the counts differ, and the score is already out of date
    sqlx::query!(
        "UPDATE app.sessions
         SET hard_jolts = $2, measured_seconds = $3, comfort_version = $4
         WHERE session_id = $1 AND motion_count = $5 AND location_count = $6",
        session_id,
        score.hard_jolts,
        score.measured_seconds,
        COMFORT_VERSION,
        session.motion_count,
        session.location_count
    )
    .execute(pool)
    .await?;

    Ok(Some(score.into()))
}

fn score(segments: &[Segment]) -> Score {
    let mut hard_jolts = 0;
    let mut measured = TimeDelta::zero();
    let mut last_peak: Option<DateTime<Utc>> = None;

    for segment in segments {
        let Some(jerk) = segment.peak_jerk else {
            continue;
        };
        measured += segment.end_time - segment.start_time;

        if jerk > HARD_JOLT {
            if last_peak.is_none_or(|end| segment.start_time - end > SAME_JOLT) {
                hard_jolts += 1;
            }
            last_peak = Some(segment.end_time);
        }
    }

    Score {
        hard_jolts,
        measured_seconds: measured.as_seconds_f64(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ride(jerks: &[Option<f64>]) -> Vec<Segment> {
        jerks
            .iter()
            .zip(0..)
            .map(|(&peak_jerk, second)| Segment {
                start_time: DateTime::UNIX_EPOCH + TimeDelta::seconds(second),
                end_time: DateTime::UNIX_EPOCH + TimeDelta::seconds(second + 1),
                from: [10.75, 59.91],
                to: [10.75, 59.91],
                roughness: None,
                sideways_motion: None,
                forwards_motion: None,
                peak_force: None,
                peak_jerk,
                speed: None,
            })
            .collect()
    }

    #[test]
    fn nearby_peaks_are_one_jolt() {
        let mut jerks = [Some(0.1); 60];
        for second in [10, 11, 14, 30] {
            jerks[second] = Some(1.0);
        }

        let comfort = Comfort::from(score(&ride(&jerks)));
        assert_eq!(comfort.hard_jolts, 2);
        assert!((comfort.per_10_min.unwrap() - 20.0).abs() < 1e-9);
    }

    #[test]
    fn time_without_motion_data_is_left_out() {
        let mut jerks = [None; 60];
        jerks[..30].fill(Some(0.1));
        jerks[5] = Some(1.0);

        let comfort = Comfort::from(score(&ride(&jerks)));
        assert!((comfort.per_10_min.unwrap() - 20.0).abs() < 1e-9);
    }

    #[test]
    fn no_motion_data_gives_no_rate() {
        for segments in [ride(&[None; 5]), Vec::new()] {
            assert_eq!(Comfort::from(score(&segments)).per_10_min, None);
        }
    }

    #[test]
    fn only_a_score_with_the_current_version_is_used() {
        let stored = |comfort_version| StoredComfort {
            hard_jolts: Some(3),
            measured_seconds: Some(1200.0),
            comfort_version,
        };

        assert_eq!(
            stored(Some(COMFORT_VERSION)).current(),
            Some(Comfort {
                hard_jolts: 3,
                per_10_min: Some(1.5)
            })
        );
        assert_eq!(stored(None).current(), None);
        assert_eq!(stored(Some(COMFORT_VERSION - 1)).current(), None);
    }
}
