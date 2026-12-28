//! Turns one Sensor Logger reading into a row for its table, with the checks the database would
//! otherwise fail the whole batch on. No serde attributes and no SQL here.

use chrono::{DateTime, TimeDelta, Utc};
use serde::Deserialize;

use crate::ingest::DataPayload;

use super::wire::{LocationPayload, ReadingPayload, XYZSensorPayload};

#[derive(Debug, PartialEq)]
pub(super) struct LocationRow {
    pub(super) session_id: String,
    pub(super) time: DateTime<Utc>,
    pub(super) latitude: f64,
    pub(super) longitude: f64,
    pub(super) altitude: Option<f64>,
    pub(super) altitude_msl: Option<f64>,
    pub(super) speed: Option<f64>,
    pub(super) bearing: Option<f64>,
    pub(super) horizontal_accuracy: Option<f64>,
    pub(super) vertical_accuracy: Option<f64>,
    pub(super) speed_accuracy: Option<f64>,
    pub(super) bearing_accuracy: Option<f64>,
}

#[derive(Debug, PartialEq)]
pub(super) struct MotionRow {
    pub(super) session_id: String,
    pub(super) sensor: String,
    pub(super) time: DateTime<Utc>,
    pub(super) x: f64,
    pub(super) y: f64,
    pub(super) z: f64,
    pub(super) accuracy: Option<i16>,
}

const NEVER_STORE: &[&str] = &[
    "camera",
    "mqtt",
    "network",
    "bluetooth",
    "bluetoothmetadata",
];

#[derive(Debug, PartialEq)]
pub(super) struct OtherRow {
    pub(super) session_id: String,
    pub(super) sensor: String,
    pub(super) time: DateTime<Utc>,
    pub(super) data: serde_json::Value,
}

#[derive(Debug, thiserror::Error)]
pub(super) enum MappingError {
    #[error("time is not a number")]
    TimeNotANumber,

    #[error("time {0} ns is before 2020-01-01")]
    TimeTooEarly(i64),

    #[error("time {0} is more than a day in the future")]
    TimeInFuture(DateTime<Utc>),

    #[error("invalid values: {0}")]
    BadValues(#[from] serde_json::Error),

    #[error("sensor type {0} not supported")]
    SensorNotSupported(String),

    #[error("coordinates ({latitude}, {longitude}) out of range")]
    CoordinatesOutOfRange { latitude: f64, longitude: f64 },

    #[error("'values' is not a JSON object")]
    NotAnObject,

    #[error("sensor {0} is never stored")]
    NeverStored(String),
}

impl MappingError {
    pub(super) fn is_ignored(&self) -> bool {
        match self {
            MappingError::NeverStored(_) => true,
            MappingError::TimeNotANumber
            | MappingError::TimeTooEarly(_)
            | MappingError::TimeInFuture(_)
            | MappingError::BadValues(_)
            | MappingError::SensorNotSupported(_)
            | MappingError::CoordinatesOutOfRange { .. }
            | MappingError::NotAnObject => false,
        }
    }
}

const MOTION_SENSORS: &[&str] = &[
    "accelerometer",
    "gyroscope",
    "magnetometer",
    "gravity",
    "totalacceleration",
    "accelerometeruncalibrated",
    "gyroscopeuncalibrated",
    "magnetometeruncalibrated",
];

pub(super) fn motion_row(
    session_id: &str,
    reading: &ReadingPayload,
) -> Result<MotionRow, MappingError> {
    if !MOTION_SENSORS.contains(&reading.name.as_str()) {
        return Err(MappingError::SensorNotSupported(reading.name.clone()));
    }

    let accuracy = reading
        .accuracy
        .as_ref()
        .and_then(|v| v.as_i64())
        .and_then(|n| i16::try_from(n).ok())
        .filter(|v| (0..=3).contains(v));

    let time = parse_reading_time(&reading.time)?;
    let XYZSensorPayload { x, y, z } = XYZSensorPayload::deserialize(&reading.values)?;

    Ok(MotionRow {
        session_id: session_id.to_owned(),
        sensor: reading.name.clone(),
        time,
        x,
        y,
        z,
        accuracy,
    })
}

pub(super) fn location_row(
    session_id: &str,
    reading: &ReadingPayload,
) -> Result<LocationRow, MappingError> {
    if reading.name != "location" {
        return Err(MappingError::SensorNotSupported(reading.name.clone()));
    }

    let time = parse_reading_time(&reading.time)?;
    let location_data = LocationPayload::deserialize(&reading.values)?;

    let (latitude, longitude) = (location_data.latitude, location_data.longitude);

    if !(-90.0..=90.0).contains(&latitude) || !(-180.0..=180.0).contains(&longitude) {
        return Err(MappingError::CoordinatesOutOfRange {
            latitude,
            longitude,
        });
    }

    Ok(LocationRow {
        session_id: session_id.to_owned(),
        time,
        latitude,
        longitude,
        altitude: location_data.altitude,
        altitude_msl: location_data.altitude_above_mean_sea_level,
        speed: unknown_if_negative(location_data.speed),
        bearing: unknown_if_negative(location_data.bearing),
        horizontal_accuracy: unknown_if_negative(location_data.horizontal_accuracy),
        vertical_accuracy: unknown_if_negative(location_data.vertical_accuracy),
        speed_accuracy: unknown_if_negative(location_data.speed_accuracy),
        bearing_accuracy: unknown_if_negative(location_data.bearing_accuracy),
    })
}

fn unknown_if_negative(v: Option<f64>) -> Option<f64> {
    v.filter(|x| *x >= 0.0)
}

pub(super) fn other_row(
    session_id: &str,
    reading: &ReadingPayload,
) -> Result<OtherRow, MappingError> {
    if NEVER_STORE.contains(&reading.name.as_str()) {
        return Err(MappingError::NeverStored(reading.name.clone()));
    }

    if !reading.values.is_object() {
        return Err(MappingError::NotAnObject);
    }

    let time = parse_reading_time(&reading.time)?;

    Ok(OtherRow {
        session_id: session_id.to_owned(),
        sensor: reading.name.clone(),
        time,
        data: reading.values.clone(),
    })
}

#[derive(Debug)]
pub(super) struct Skipped {
    pub(super) sensor: String,
    pub(super) error: MappingError,
}

#[derive(Default)]
pub(super) struct SortedReadings {
    pub(super) motion: Vec<MotionRow>,
    pub(super) location: Vec<LocationRow>,
    pub(super) other: Vec<OtherRow>,
    pub(super) skipped: Vec<Skipped>,
}

const MAX_LABEL_CHARS: usize = 200; // CHECK (length(label) <= 200) on sessions

impl SortedReadings {
    pub(super) fn time_range(&self) -> Option<(DateTime<Utc>, DateTime<Utc>)> {
        Some((self.extract_time().min()?, self.extract_time().max()?))
    }

    fn extract_time(&self) -> impl Iterator<Item = DateTime<Utc>> + '_ {
        self.motion
            .iter()
            .map(|row| row.time)
            .chain(self.location.iter().map(|row| row.time))
            .chain(self.other.iter().map(|row| row.time))
    }

    pub(super) fn label(&self) -> Option<String> {
        self.other
            .iter()
            .filter(|row| row.sensor == "annotation")
            .filter_map(|row| Some((row.time, row.data.get("text")?.as_str()?.trim())))
            .filter(|(_, text)| !text.is_empty())
            .min_by_key(|(time, _)| *time)
            .map(|(_, text)| text.chars().take(MAX_LABEL_CHARS).collect())
    }
}

pub(super) fn sort_readings(push: &DataPayload) -> SortedReadings {
    let mut sorted = SortedReadings::default();

    for reading in &push.payload {
        match reading.name.as_str() {
            name if MOTION_SENSORS.contains(&name) => keep(
                motion_row(&push.session_id, reading),
                &mut sorted.motion,
                &mut sorted.skipped,
                name,
            ),
            name @ "location" => keep(
                location_row(&push.session_id, reading),
                &mut sorted.location,
                &mut sorted.skipped,
                name,
            ),
            name => keep(
                other_row(&push.session_id, reading),
                &mut sorted.other,
                &mut sorted.skipped,
                name,
            ),
        }
    }

    sorted
}

fn keep<T>(
    result: Result<T, MappingError>,
    rows: &mut Vec<T>,
    skipped: &mut Vec<Skipped>,
    name: &str,
) {
    match result {
        Ok(row) => rows.push(row),
        Err(e) => skipped.push(Skipped {
            sensor: name.to_owned(),
            error: e,
        }),
    }
}

const EARLIEST_NS: i64 = 1_577_836_800 * 1_000_000_000; // 2020-01-01T00:00:00Z

fn parse_reading_time(value: &serde_json::Value) -> Result<DateTime<Utc>, MappingError> {
    let nanos = match (value.as_i64(), value.as_f64()) {
        (Some(ns), _) => ns,
        (None, Some(f)) => f as i64,
        (None, None) => return Err(MappingError::TimeNotANumber),
    };

    if nanos < EARLIEST_NS {
        return Err(MappingError::TimeTooEarly(nanos));
    }

    let parsed_time = DateTime::from_timestamp_nanos(nanos);
    if parsed_time > Utc::now() + TimeDelta::days(1) {
        return Err(MappingError::TimeInFuture(parsed_time));
    }

    Ok(parsed_time)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    // --- parse_reading_time ------------------------------------------------------------

    /// Parses a JSON number the same way serde does for `time` in a push.
    fn num(raw: &str) -> Value {
        serde_json::from_str(raw).expect("valid JSON number")
    }

    fn utc(rfc3339: &str) -> DateTime<Utc> {
        rfc3339.parse().expect("valid RFC 3339 time")
    }

    /// Nanoseconds since 1970 for a time relative to now.
    fn nanos_from_now(delta: TimeDelta) -> String {
        (Utc::now() + delta)
            .timestamp_nanos_opt()
            .expect("in range")
            .to_string()
    }

    #[test]
    fn converts_integer_nanoseconds_exactly() {
        let time = parse_reading_time(&num("1698501144401773000")).expect("valid");

        assert_eq!(time, utc("2023-10-28T13:52:24.401773Z"));
    }

    #[test]
    fn converts_decimal_nanoseconds_to_the_microsecond() {
        // An f64 can't hold every nanosecond, so only compare to the microsecond (what Postgres stores)
        let time = parse_reading_time(&num("1698501144401773000.0")).expect("valid");
        let off_by = (time - utc("2023-10-28T13:52:24.401773Z")).abs();

        assert!(off_by < TimeDelta::microseconds(1), "off by {off_by}");
    }

    #[test]
    fn accepts_exactly_2020_01_01() {
        let time = parse_reading_time(&num(&EARLIEST_NS.to_string())).expect("valid");

        assert_eq!(time, utc("2020-01-01T00:00:00Z"));
    }

    #[test]
    fn accepts_a_time_shortly_in_the_future() {
        // A phone clock can run a little ahead of the server's
        assert!(parse_reading_time(&num(&nanos_from_now(TimeDelta::hours(1)))).is_ok());
    }

    #[test]
    fn rejects_one_nanosecond_before_2020() {
        let result = parse_reading_time(&num(&(EARLIEST_NS - 1).to_string()));

        assert!(
            matches!(result, Err(MappingError::TimeTooEarly(ns)) if ns == EARLIEST_NS - 1),
            "got {result:?}"
        );
    }

    #[test]
    fn rejects_times_before_2020() {
        for raw in ["946684800000000000", "0", "-5", "1698501144"] {
            // 1698501144 is seconds instead of nanoseconds: a likely bug in a client
            let result = parse_reading_time(&num(raw));
            assert!(
                matches!(result, Err(MappingError::TimeTooEarly(_))),
                "{raw}: got {result:?}"
            );
        }
    }

    #[test]
    fn rejects_times_more_than_a_day_ahead() {
        let in_two_days = nanos_from_now(TimeDelta::days(2));
        for raw in [in_two_days.as_str(), "4102444800000000000"] {
            let result = parse_reading_time(&num(raw));
            assert!(
                matches!(result, Err(MappingError::TimeInFuture(_))),
                "{raw}: got {result:?}"
            );
        }
    }

    #[test]
    fn rejects_numbers_too_large_for_i64() {
        // Above i64::MAX: serde gives no i64, the f64 path saturates to i64::MAX (year 2262)
        for raw in ["10000000000000000000", "99999999999999999999", "1e300"] {
            let result = parse_reading_time(&num(raw));
            assert!(
                matches!(result, Err(MappingError::TimeInFuture(_))),
                "{raw}: got {result:?}"
            );
        }
    }

    #[test]
    fn rejects_time_that_is_not_a_number() {
        // A number sent as a string is still not a number: the app always sends real numbers
        for value in [
            json!("soon"),
            json!("1698501144401773000"),
            Value::Null,
            json!(true),
            json!([1698501144401773000_i64]),
            json!({ "ns": 1698501144401773000_i64 }),
        ] {
            let result = parse_reading_time(&value);
            assert!(
                matches!(result, Err(MappingError::TimeNotANumber)),
                "{value}: got {result:?}"
            );
        }
    }

    #[test]
    fn time_errors_have_readable_messages() {
        let err = parse_reading_time(&num("946684800000000000")).unwrap_err();

        assert_eq!(
            err.to_string(),
            "time 946684800000000000 ns is before 2020-01-01"
        );
    }

    // --- motion_row ----------------------------------------------------------------

    /// A valid accelerometer reading, as a JSON value tests can change.
    fn motion_json() -> Value {
        json!({
            "name": "accelerometer",
            "time": 1698501144401773000_i64,
            "values": { "x": 0.1, "y": 9.8, "z": 0.2 }
        })
    }

    fn reading(json: Value) -> ReadingPayload {
        serde_json::from_value(json).expect("valid reading")
    }

    #[test]
    fn maps_a_motion_reading() {
        let row = motion_row("s1", &reading(motion_json())).expect("valid");

        assert_eq!(
            row,
            MotionRow {
                session_id: "s1".into(),
                sensor: "accelerometer".into(),
                time: utc("2023-10-28T13:52:24.401773Z"),
                x: 0.1,
                y: 9.8,
                z: 0.2,
                accuracy: None,
            }
        );
    }

    #[test]
    fn maps_every_accepted_sensor() {
        for name in MOTION_SENSORS {
            let mut json = motion_json();
            json["name"] = (*name).into();

            let row = motion_row("s1", &reading(json)).expect(name);

            assert_eq!(row.sensor, *name);
        }
    }

    #[test]
    fn keeps_accuracy_from_0_to_3() {
        for accuracy in 0..=3 {
            let mut json = motion_json();
            json["accuracy"] = accuracy.into();

            let row = motion_row("s1", &reading(json)).expect("valid");

            assert_eq!(row.accuracy, Some(accuracy));
        }
    }

    #[test]
    fn drops_accuracy_outside_0_to_3() {
        for accuracy in [-1, 4, 7] {
            let mut json = motion_json();
            json["accuracy"] = accuracy.into();

            let row = motion_row("s1", &reading(json)).expect("still a valid reading");

            assert_eq!(row.accuracy, None, "accuracy {accuracy}");
        }
    }

    #[test]
    fn keeps_a_reading_without_accuracy() {
        // iOS never sends accuracy, so a missing or null one must not cost the reading
        let mut with_null = motion_json();
        with_null["accuracy"] = Value::Null;

        for json in [motion_json(), with_null] {
            let row = motion_row("s1", &reading(json)).expect("still a valid reading");

            assert_eq!(row.accuracy, None);
        }
    }

    #[test]
    fn drops_accuracy_that_is_not_a_small_integer() {
        for accuracy in [
            json!("high"),
            json!("2"),
            json!(2.5),
            json!(true),
            json!([2]),
            json!(40000),
            json!(i64::MAX),
        ] {
            let mut json = motion_json();
            json["accuracy"] = accuracy.clone();

            let row = motion_row("s1", &reading(json)).expect("still a valid reading");

            assert_eq!(row.accuracy, None, "accuracy {accuracy}");
        }
    }

    #[test]
    fn ignores_extra_keys_in_values() {
        let mut json = motion_json();
        json["values"]["somethingNew"] = 42.into();

        assert!(motion_row("s1", &reading(json)).is_ok());
    }

    #[test]
    fn rejects_a_sensor_that_is_not_motion() {
        let mut json = motion_json();
        json["name"] = "location".into();

        let result = motion_row("s1", &reading(json));

        assert!(
            matches!(&result, Err(MappingError::SensorNotSupported(name)) if name == "location"),
            "got {result:?}"
        );
    }

    #[test]
    fn rejects_missing_z() {
        let mut json = motion_json();
        json["values"].as_object_mut().expect("object").remove("z");

        let err = motion_row("s1", &reading(json)).unwrap_err();

        assert!(matches!(err, MappingError::BadValues(_)), "got {err:?}");
        assert!(err.to_string().contains("missing field `z`"), "got: {err}");
    }

    #[test]
    fn rejects_text_instead_of_a_number() {
        let mut json = motion_json();
        json["values"]["x"] = "abc".into();

        let err = motion_row("s1", &reading(json)).unwrap_err();

        assert!(matches!(err, MappingError::BadValues(_)), "got {err:?}");
    }

    #[test]
    fn rejects_values_that_are_null() {
        let mut json = motion_json();
        json["values"] = Value::Null;

        let err = motion_row("s1", &reading(json)).unwrap_err();

        assert!(matches!(err, MappingError::BadValues(_)), "got {err:?}");
    }

    #[test]
    fn passes_time_errors_through() {
        let mut json = motion_json();
        json["time"] = 946684800000000000_i64.into(); // year 2000

        let result = motion_row("s1", &reading(json));

        assert!(
            matches!(result, Err(MappingError::TimeTooEarly(_))),
            "got {result:?}"
        );
    }

    /// Documents serde behaviour: a derived struct also accepts an array, by field order.
    /// If you start requiring an object, flip this test to expect BadValues.
    #[test]
    fn accepts_values_as_an_array_in_x_y_z_order() {
        let mut json = motion_json();
        json["values"] = json!([0.1, 9.8, 0.2]);

        let row = motion_row("s1", &reading(json)).expect("serde reads structs from arrays");

        assert_eq!((row.x, row.y, row.z), (0.1, 9.8, 0.2));
    }

    // --- location_row --------------------------------------------------------------

    /// A full, valid location reading (Oslo, Jernbanetorget), as JSON tests can change.
    fn location_json() -> Value {
        json!({
            "name": "location",
            "time": 1698501144401773000_i64,
            "values": {
                "latitude": 59.9111,
                "longitude": 10.7503,
                "altitude": 23.1,
                "altitudeAboveMeanSeaLevel": -16.4,
                "speed": 8.2,
                "bearing": 91.0,
                "horizontalAccuracy": 4.0,
                "verticalAccuracy": 3.0,
                "speedAccuracy": 0.5,
                "bearingAccuracy": 2.0
            }
        })
    }

    /// The six fields where the phone sends a negative number to mean "unknown".
    const NEGATIVE_MEANS_UNKNOWN: [&str; 6] = [
        "speed",
        "bearing",
        "horizontalAccuracy",
        "verticalAccuracy",
        "speedAccuracy",
        "bearingAccuracy",
    ];

    #[test]
    fn maps_a_full_location_reading() {
        let row = location_row("s1", &reading(location_json())).expect("valid");

        assert_eq!(
            row,
            LocationRow {
                session_id: "s1".into(),
                time: utc("2023-10-28T13:52:24.401773Z"),
                latitude: 59.9111,
                longitude: 10.7503,
                altitude: Some(23.1),
                altitude_msl: Some(-16.4),
                speed: Some(8.2),
                bearing: Some(91.0),
                horizontal_accuracy: Some(4.0),
                vertical_accuracy: Some(3.0),
                speed_accuracy: Some(0.5),
                bearing_accuracy: Some(2.0),
            }
        );
    }

    #[test]
    fn needs_only_latitude_and_longitude() {
        let mut json = location_json();
        json["values"] = json!({ "latitude": 59.9111, "longitude": 10.7503 });

        let row = location_row("s1", &reading(json)).expect("valid");

        assert_eq!((row.latitude, row.longitude), (59.9111, 10.7503));
        assert_eq!(row.altitude, None);
        assert_eq!(row.altitude_msl, None);
        assert_eq!(row.speed, None);
        assert_eq!(row.bearing, None);
        assert_eq!(row.horizontal_accuracy, None);
        assert_eq!(row.vertical_accuracy, None);
        assert_eq!(row.speed_accuracy, None);
        assert_eq!(row.bearing_accuracy, None);
    }

    #[test]
    fn turns_negative_into_unknown_for_all_six_fields() {
        let mut json = location_json();
        for key in NEGATIVE_MEANS_UNKNOWN {
            json["values"][key] = (-1.0).into();
        }

        let row = location_row("s1", &reading(json)).expect("valid");

        assert_eq!(row.speed, None, "speed");
        assert_eq!(row.bearing, None, "bearing");
        assert_eq!(row.horizontal_accuracy, None, "horizontal_accuracy");
        assert_eq!(row.vertical_accuracy, None, "vertical_accuracy");
        assert_eq!(row.speed_accuracy, None, "speed_accuracy");
        assert_eq!(row.bearing_accuracy, None, "bearing_accuracy");
    }

    #[test]
    fn keeps_zero_speed_and_bearing() {
        // Zero is a real measurement (standing still, heading north), not "unknown"
        let mut json = location_json();
        json["values"]["speed"] = 0.0.into();
        json["values"]["bearing"] = 0.0.into();

        let row = location_row("s1", &reading(json)).expect("valid");

        assert_eq!(row.speed, Some(0.0));
        assert_eq!(row.bearing, Some(0.0));
    }

    #[test]
    fn keeps_negative_altitude() {
        // Below sea level is real, so altitude is never turned into "unknown"
        let mut json = location_json();
        json["values"]["altitude"] = (-12.5).into();

        let row = location_row("s1", &reading(json)).expect("valid");

        assert_eq!(row.altitude, Some(-12.5));
        assert_eq!(row.altitude_msl, Some(-16.4));
    }

    #[test]
    fn accepts_coordinates_on_the_boundaries() {
        for (lat, lon) in [(90.0, 180.0), (-90.0, -180.0)] {
            let mut json = location_json();
            json["values"]["latitude"] = lat.into();
            json["values"]["longitude"] = lon.into();

            assert!(location_row("s1", &reading(json)).is_ok(), "({lat}, {lon})");
        }
    }

    #[test]
    fn rejects_coordinates_out_of_range() {
        // Tighten to `matches!(…, Err(MappingError::CoordinatesOutOfRange { .. }))` once that variant exists
        for (lat, lon) in [(90.1, 0.0), (-91.0, 0.0), (0.0, 180.5), (0.0, -181.0)] {
            let mut json = location_json();
            json["values"]["latitude"] = lat.into();
            json["values"]["longitude"] = lon.into();

            let result = location_row("s1", &reading(json));

            assert!(
                result.is_err(),
                "({lat}, {lon}) should be rejected, got {result:?}"
            );
        }
    }

    #[test]
    fn rejects_missing_latitude() {
        let mut json = location_json();
        json["values"]
            .as_object_mut()
            .expect("object")
            .remove("latitude");

        let err = location_row("s1", &reading(json)).unwrap_err();

        assert!(matches!(err, MappingError::BadValues(_)), "got {err:?}");
        assert!(
            err.to_string().contains("missing field `latitude`"),
            "got: {err}"
        );
    }

    #[test]
    fn rejects_a_reading_that_is_not_location() {
        let result = location_row("s1", &reading(motion_json()));

        assert!(
            matches!(&result, Err(MappingError::SensorNotSupported(name)) if name == "accelerometer"),
            "got {result:?}"
        );
    }

    #[test]
    fn passes_location_time_errors_through() {
        let mut json = location_json();
        json["time"] = 946684800000000000_i64.into(); // year 2000

        let result = location_row("s1", &reading(json));

        assert!(
            matches!(result, Err(MappingError::TimeTooEarly(_))),
            "got {result:?}"
        );
    }

    // --- other_row -----------------------------------------------------------------

    /// A valid barometer reading: a sensor without its own table.
    fn other_json() -> Value {
        json!({
            "name": "barometer",
            "time": 1698501144401773000_i64,
            "values": { "pressure": 1013.2, "relativeAltitude": 0.4 }
        })
    }

    #[test]
    fn maps_an_other_reading() {
        let row = other_row("s1", &reading(other_json())).expect("valid");

        assert_eq!(
            row,
            OtherRow {
                session_id: "s1".into(),
                sensor: "barometer".into(),
                time: utc("2023-10-28T13:52:24.401773Z"),
                data: json!({ "pressure": 1013.2, "relativeAltitude": 0.4 }),
            }
        );
    }

    #[test]
    fn keeps_values_exactly_as_sent() {
        // Strings, booleans and nested objects all go into JSONB unchanged
        let values = json!({
            "batteryLevel": 0.82,
            "batteryState": "charging",
            "lowPowerMode": false,
            "nested": { "list": [1, 2, 3] }
        });
        let mut json = other_json();
        json["name"] = "battery".into();
        json["values"] = values.clone();

        let row = other_row("s1", &reading(json)).expect("valid");

        assert_eq!(row.sensor, "battery");
        assert_eq!(row.data, values);
    }

    #[test]
    fn accepts_sensors_nobody_has_heard_of_yet() {
        let mut json = other_json();
        json["name"] = "somethingnew".into();

        assert!(other_row("s1", &reading(json)).is_ok());
    }

    #[test]
    fn accepts_an_empty_object() {
        // Valid for the database's CHECK (jsonb_typeof = 'object'), so it is stored
        let mut json = other_json();
        json["values"] = json!({});

        let row = other_row("s1", &reading(json)).expect("valid");

        assert_eq!(row.data, json!({}));
    }

    #[test]
    fn never_stores_privacy_or_large_sensors() {
        for name in NEVER_STORE {
            let mut json = other_json();
            json["name"] = (*name).into();

            let result = other_row("s1", &reading(json));

            assert!(
                matches!(&result, Err(MappingError::NeverStored(n)) if n == name),
                "{name}: got {result:?}"
            );
        }
    }

    #[test]
    fn checks_never_store_before_anything_else() {
        // A camera reading with a broken time and broken values is still refused as "never store",
        // so nothing about its contents is looked at or logged
        let mut json = other_json();
        json["name"] = "camera".into();
        json["time"] = 0.into();
        json["values"] = Value::Null;

        let result = other_row("s1", &reading(json));

        assert!(
            matches!(result, Err(MappingError::NeverStored(_))),
            "got {result:?}"
        );
    }

    #[test]
    fn rejects_values_that_are_not_an_object() {
        for values in [
            Value::Null,
            json!([1, 2, 3]),
            json!(42),
            json!("text"),
            json!(true),
        ] {
            let mut json = other_json();
            json["values"] = values.clone();

            let result = other_row("s1", &reading(json));

            assert!(
                matches!(result, Err(MappingError::NotAnObject)),
                "{values}: got {result:?}"
            );
        }
    }

    #[test]
    fn passes_other_time_errors_through() {
        let mut json = other_json();
        json["time"] = 946684800000000000_i64.into(); // year 2000

        let result = other_row("s1", &reading(json));

        assert!(
            matches!(result, Err(MappingError::TimeTooEarly(_))),
            "got {result:?}"
        );
    }

    // --- sort_readings -------------------------------------------------------------

    /// A push with the given readings, from a session called "s1".
    fn push_with(readings: Vec<Value>) -> DataPayload {
        serde_json::from_value(json!({
            "messageId": 1,
            "sessionId": "s1",
            "deviceId": "d1",
            "payload": readings
        }))
        .expect("valid push")
    }

    /// The sensor names in `skipped`, in order.
    fn skipped_names(sorted: &SortedReadings) -> Vec<&str> {
        sorted.skipped.iter().map(|s| s.sensor.as_str()).collect()
    }

    #[test]
    fn sorts_a_mixed_push_into_the_right_tables() {
        let mut gyroscope = motion_json();
        gyroscope["name"] = "gyroscope".into();
        let push = push_with(vec![
            motion_json(),
            gyroscope,
            location_json(),
            other_json(),
        ]);

        let sorted = sort_readings(&push);

        assert_eq!(sorted.motion.len(), 2);
        assert_eq!(sorted.location.len(), 1);
        assert_eq!(sorted.other.len(), 1);
        assert!(sorted.skipped.is_empty(), "skipped: {:?}", sorted.skipped);
    }

    #[test]
    fn gives_every_row_the_push_session_id() {
        let push = push_with(vec![motion_json(), location_json(), other_json()]);

        let sorted = sort_readings(&push);

        assert_eq!(sorted.motion[0].session_id, "s1");
        assert_eq!(sorted.location[0].session_id, "s1");
        assert_eq!(sorted.other[0].session_id, "s1");
    }

    #[test]
    fn keeps_payload_order_within_a_table() {
        let readings = (1..=3)
            .map(|i| {
                let mut json = motion_json();
                json["values"]["x"] = f64::from(i).into();
                json
            })
            .collect();

        let sorted = sort_readings(&push_with(readings));

        let xs: Vec<f64> = sorted.motion.iter().map(|row| row.x).collect();
        assert_eq!(xs, [1.0, 2.0, 3.0]);
    }

    #[test]
    fn returns_nothing_for_an_empty_payload() {
        let sorted = sort_readings(&push_with(vec![]));

        assert!(sorted.motion.is_empty());
        assert!(sorted.location.is_empty());
        assert!(sorted.other.is_empty());
        assert!(sorted.skipped.is_empty());
    }

    #[test]
    fn sends_unknown_sensors_to_other() {
        let mut json = other_json();
        json["name"] = "somethingnew".into();

        let sorted = sort_readings(&push_with(vec![json]));

        assert_eq!(sorted.other.len(), 1);
        assert_eq!(sorted.other[0].sensor, "somethingnew");
    }

    #[test]
    fn one_bad_reading_does_not_spoil_the_rest() {
        // The main reason for per-reading handling: HTTP Push does not buffer, so a whole push
        // must never be lost because of one bad reading
        let mut bad_location = location_json();
        bad_location["values"]["latitude"] = 91.0.into();
        let push = push_with(vec![motion_json(), bad_location, other_json()]);

        let sorted = sort_readings(&push);

        assert_eq!(sorted.motion.len(), 1);
        assert_eq!(sorted.other.len(), 1);
        assert!(sorted.location.is_empty());
        assert_eq!(skipped_names(&sorted), ["location"]);
        assert!(
            matches!(
                sorted.skipped[0].error,
                MappingError::CoordinatesOutOfRange { .. }
            ),
            "got {:?}",
            sorted.skipped[0].error
        );
    }

    #[test]
    fn a_broken_motion_reading_is_skipped_not_stored_as_other() {
        // If the motion arm fell through to `_`, a broken accelerometer reading would end up in
        // other_readings, where nobody would look for it
        let mut broken = motion_json();
        broken["values"]
            .as_object_mut()
            .expect("object")
            .remove("z");

        let sorted = sort_readings(&push_with(vec![broken]));

        assert!(sorted.motion.is_empty());
        assert!(
            sorted.other.is_empty(),
            "stored as other: {:?}",
            sorted.other
        );
        assert_eq!(skipped_names(&sorted), ["accelerometer"]);
        assert!(matches!(
            sorted.skipped[0].error,
            MappingError::BadValues(_)
        ));
    }

    #[test]
    fn skips_never_store_sensors_with_their_name() {
        let mut camera = other_json();
        camera["name"] = "camera".into();
        let mut network = other_json();
        network["name"] = "network".into();

        let sorted = sort_readings(&push_with(vec![camera, network, motion_json()]));

        assert_eq!(sorted.motion.len(), 1);
        assert!(sorted.other.is_empty());
        assert_eq!(skipped_names(&sorted), ["camera", "network"]);
        assert!(
            sorted
                .skipped
                .iter()
                .all(|s| matches!(s.error, MappingError::NeverStored(_)))
        );
    }

    #[test]
    fn skips_readings_with_bad_time_in_every_table() {
        let readings = [motion_json(), location_json(), other_json()]
            .into_iter()
            .map(|mut json| {
                json["time"] = 946684800000000000_i64.into(); // year 2000
                json
            })
            .collect();

        let sorted = sort_readings(&push_with(readings));

        assert!(sorted.motion.is_empty());
        assert!(sorted.location.is_empty());
        assert!(sorted.other.is_empty());
        assert_eq!(
            skipped_names(&sorted),
            ["accelerometer", "location", "barometer"]
        );
    }

    #[test]
    fn a_time_that_is_not_a_number_skips_only_that_reading() {
        // The push from the first curl test: before `time` was a `Value`, serde rejected it whole
        let mut text_time = motion_json();
        text_time["time"] = "soon".into();
        let mut no_time = location_json();
        no_time.as_object_mut().expect("object").remove("time");
        let push = push_with(vec![text_time, no_time, motion_json(), other_json()]);

        let sorted = sort_readings(&push);

        assert_eq!(sorted.motion.len(), 1);
        assert_eq!(sorted.other.len(), 1);
        assert!(sorted.location.is_empty());
        assert_eq!(skipped_names(&sorted), ["accelerometer", "location"]);
        assert!(
            sorted
                .skipped
                .iter()
                .all(|s| matches!(s.error, MappingError::TimeNotANumber)),
            "got {:?}",
            sorted.skipped
        );
    }

    // --- time_range ----------------------------------------------------------------

    /// The same reading at another time: 2023-10-28T13:52:{seconds}Z.
    fn at_second(mut json: Value, seconds: i64) -> Value {
        json["time"] = (1_698_501_120_i64 + seconds)
            .saturating_mul(1_000_000_000)
            .into();
        json
    }

    fn second(seconds: u32) -> DateTime<Utc> {
        utc(&format!("2023-10-28T13:52:{seconds:02}Z"))
    }

    #[test]
    fn has_no_range_for_an_empty_push() {
        assert_eq!(sort_readings(&push_with(vec![])).time_range(), None);
    }

    #[test]
    fn has_no_range_when_every_reading_is_skipped() {
        let mut camera = other_json();
        camera["name"] = "camera".into();
        let mut too_early = motion_json();
        too_early["time"] = 946684800000000000_i64.into(); // year 2000

        let sorted = sort_readings(&push_with(vec![camera, too_early]));

        assert_eq!(sorted.skipped.len(), 2);
        assert_eq!(sorted.time_range(), None);
    }

    #[test]
    fn one_reading_is_both_start_and_end() {
        let sorted = sort_readings(&push_with(vec![at_second(motion_json(), 10)]));

        assert_eq!(sorted.time_range(), Some((second(10), second(10))));
    }

    #[test]
    fn finds_earliest_and_latest_in_any_order() {
        let readings = [30, 10, 50, 20]
            .into_iter()
            .map(|s| at_second(motion_json(), s))
            .collect();

        let sorted = sort_readings(&push_with(readings));

        assert_eq!(sorted.time_range(), Some((second(10), second(50))));
    }

    #[test]
    fn looks_at_all_three_tables() {
        // Earliest in `other`, latest in `location`, motion in between: forgetting any one
        // `.chain(...)` changes the answer
        let push = push_with(vec![
            at_second(motion_json(), 20),
            at_second(location_json(), 40),
            at_second(other_json(), 5),
        ]);

        let sorted = sort_readings(&push);

        assert_eq!(sorted.time_range(), Some((second(5), second(40))));
    }

    #[test]
    fn each_table_alone_gives_its_own_range() {
        // Catches a chain that leaves one table out even when the other two are empty
        for json in [motion_json(), location_json(), other_json()] {
            let name = json["name"].clone();
            let push = push_with(vec![at_second(json.clone(), 7), at_second(json, 9)]);

            let range = sort_readings(&push).time_range();

            assert_eq!(range, Some((second(7), second(9))), "{name}");
        }
    }

    #[test]
    fn ignores_the_time_of_skipped_readings() {
        // A location 1 s earlier than the rest, but with an invalid latitude: it is skipped,
        // so it must not become the session's first reading
        let mut bad_location = at_second(location_json(), 1);
        bad_location["values"]["latitude"] = 91.0.into();
        let push = push_with(vec![
            bad_location,
            at_second(motion_json(), 2),
            at_second(other_json(), 3),
        ]);

        let sorted = sort_readings(&push);

        assert_eq!(sorted.skipped.len(), 1);
        assert_eq!(sorted.time_range(), Some((second(2), second(3))));
    }

    // --- label ---------------------------------------------------------------------

    /// An annotation with the given values, at 2023-10-28T13:52:{seconds}Z.
    fn annotation_with(values: Value, seconds: i64) -> Value {
        at_second(
            json!({
                "name": "annotation",
                "time": 0,
                "values": values
            }),
            seconds,
        )
    }

    fn annotation(text: &str, seconds: i64) -> Value {
        annotation_with(
            json!({ "text": text, "millisecond_press_duration": 120 }),
            seconds,
        )
    }

    fn label_of(readings: Vec<Value>) -> Option<String> {
        sort_readings(&push_with(readings)).label()
    }

    #[test]
    fn has_no_label_without_annotations() {
        assert_eq!(
            label_of(vec![motion_json(), location_json(), other_json()]),
            None
        );
    }

    #[test]
    fn uses_the_annotation_text_as_label() {
        let label = label_of(vec![motion_json(), annotation("Ljabru → Majorstuen", 5)]);

        assert_eq!(label.as_deref(), Some("Ljabru → Majorstuen"));
    }

    #[test]
    fn trims_whitespace_around_the_text() {
        let label = label_of(vec![annotation("  Line 19\n", 5)]);

        assert_eq!(label.as_deref(), Some("Line 19"));
    }

    #[test]
    fn has_no_label_when_every_text_is_blank() {
        let label = label_of(vec![annotation("", 5), annotation(" \t\n ", 6)]);

        assert_eq!(label, None);
    }

    #[test]
    fn a_blank_first_annotation_does_not_hide_a_later_one() {
        let label = label_of(vec![annotation("   ", 1), annotation("Line 19", 2)]);

        assert_eq!(label.as_deref(), Some("Line 19"));
    }

    #[test]
    fn ignores_annotations_without_text_as_a_string() {
        for values in [
            json!({}),
            json!({ "text": null }),
            json!({ "text": 42 }),
            json!({ "text": ["Line 19"] }),
            json!({ "millisecond_press_duration": 120 }),
        ] {
            let label = label_of(vec![annotation_with(values.clone(), 5)]);

            assert_eq!(label, None, "{values}");
        }
    }

    #[test]
    fn the_earliest_annotation_wins_in_any_order() {
        let label = label_of(vec![
            annotation("third", 30),
            annotation("first", 10),
            annotation("second", 20),
        ]);

        assert_eq!(label.as_deref(), Some("first"));
    }

    #[test]
    fn only_annotations_give_a_label() {
        let mut not_annotation = other_json();
        not_annotation["values"]["text"] = "from a barometer".into();

        assert_eq!(label_of(vec![not_annotation]), None);
    }

    #[test]
    fn a_skipped_annotation_gives_no_label() {
        let mut too_early = annotation("from 2000", 5);
        too_early["time"] = 946684800000000000_i64.into(); // year 2000

        assert_eq!(label_of(vec![too_early]), None);
    }

    #[test]
    fn keeps_a_label_of_exactly_200_characters() {
        let text = "ø".repeat(MAX_LABEL_CHARS);

        let label = label_of(vec![annotation(&text, 5)]);

        assert_eq!(label, Some(text));
    }

    #[test]
    fn cuts_a_long_label_to_200_characters_not_bytes() {
        // The database CHECK counts characters; "ø" is 2 bytes, so a byte limit would cut too much
        let label = label_of(vec![annotation(&"ø".repeat(250), 5)]).expect("a label");

        assert_eq!(label.chars().count(), MAX_LABEL_CHARS);
        assert!(label.chars().all(|c| c == 'ø'), "got {label}");
    }
}
