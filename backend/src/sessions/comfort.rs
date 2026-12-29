use chrono::{DateTime, TimeDelta, Utc};
use serde::Serialize;

use super::track::Segment;

/// In m/s³. Tuned on one tram ride: raise it if too many jolts are counted
const HARD_JOLT: f64 = 0.8;
/// Peaks closer together than this belong to the same jolt
const SAME_JOLT: TimeDelta = TimeDelta::seconds(3);

#[derive(Serialize)]
pub(super) struct Comfort {
    hard_jolts: u32,
    /// `None` when the ride has no motion data
    per_10_min: Option<f64>,
}

pub(super) fn score(segments: &[Segment]) -> Comfort {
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

    let minutes = measured.as_seconds_f64() / 60.0;
    Comfort {
        hard_jolts,
        per_10_min: (minutes > 0.0).then(|| f64::from(hard_jolts) / minutes * 10.0),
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

        let comfort = score(&ride(&jerks));
        assert_eq!(comfort.hard_jolts, 2);
        assert!((comfort.per_10_min.unwrap() - 20.0).abs() < 1e-9);
    }

    #[test]
    fn time_without_motion_data_is_left_out() {
        let mut jerks = [None; 60];
        jerks[..30].fill(Some(0.1));
        jerks[5] = Some(1.0);

        assert!((score(&ride(&jerks)).per_10_min.unwrap() - 20.0).abs() < 1e-9);
    }

    #[test]
    fn no_motion_data_gives_no_rate() {
        assert_eq!(score(&ride(&[None; 5])).per_10_min, None);
        assert_eq!(score(&[]).per_10_min, None);
    }
}
