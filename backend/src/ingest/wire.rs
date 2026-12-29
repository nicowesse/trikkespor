//! The JSON that Sensor Logger sends with HTTP Push. Only serde types, no logic.
//!
//! A type error here rejects the whole push, so per-reading fields that might be malformed
//! (`time`, `accuracy`) stay `serde_json::Value` and `map` checks them per reading.
//! Fields that are never used (`userId`) are left out.

use serde::Deserialize;

use crate::ids::{DeviceId, SessionId};

/// Payloads
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct DataPayload {
    pub(super) message_id: i32,
    pub(super) session_id: SessionId,
    pub(super) device_id: DeviceId,
    pub(super) payload: Vec<ReadingPayload>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ReadingPayload {
    pub(super) name: String,
    #[serde(default)]
    pub(super) time: serde_json::Value,
    pub(super) accuracy: Option<serde_json::Value>,
    pub(super) values: serde_json::Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct LocationPayload {
    pub(super) longitude: f64,
    pub(super) latitude: f64,

    pub(super) altitude: Option<f64>,
    pub(super) speed_accuracy: Option<f64>,
    pub(super) bearing_accuracy: Option<f64>,
    pub(super) altitude_above_mean_sea_level: Option<f64>,
    pub(super) bearing: Option<f64>,
    pub(super) horizontal_accuracy: Option<f64>,
    pub(super) vertical_accuracy: Option<f64>,
    pub(super) speed: Option<f64>,
}

#[derive(Deserialize)]
pub(super) struct XYZSensorPayload {
    pub(super) x: f64,
    pub(super) y: f64,
    pub(super) z: f64,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    /// A valid push with one accelerometer reading. Each test changes only what it is about.
    fn sample() -> Value {
        json!({
            "messageId": 3,
            "sessionId": "a1b2c3",
            "deviceId": "d4e5f6",
            "payload": [
                {
                    "name": "accelerometer",
                    "time": 1698501144401773000_i64,
                    "values": { "x": 0.1, "y": 9.8, "z": 0.2 }
                }
            ]
        })
    }

    fn parse(body: Value) -> Result<DataPayload, serde_json::Error> {
        serde_json::from_value(body)
    }

    fn remove(body: &mut Value, key: &str) {
        body.as_object_mut().expect("body is an object").remove(key);
    }

    // --- accepted ---------------------------------------------------------------

    #[test]
    fn parses_a_minimal_push() {
        let push = parse(sample()).expect("should parse");

        assert_eq!(push.message_id, 3);
        assert_eq!(push.session_id.as_str(), "a1b2c3");
        assert_eq!(push.device_id.as_str(), "d4e5f6");
        assert_eq!(push.payload.len(), 1);

        let reading = &push.payload[0];
        assert_eq!(reading.name, "accelerometer");
        assert_eq!(reading.time.as_i64(), Some(1698501144401773000));
        assert_eq!(reading.accuracy, None);
        assert_eq!(reading.values["y"], 9.8);
    }

    #[test]
    fn ignores_user_id() {
        let mut body = sample();
        body["userId"] = "d738d".into();

        let push = parse(body).expect("should parse");

        assert_eq!(push.session_id.as_str(), "a1b2c3");
    }

    #[test]
    fn ignores_unknown_top_level_fields() {
        let mut body = sample();
        body["appVersion"] = "1.60.0".into();

        assert!(parse(body).is_ok());
    }

    #[test]
    fn keeps_readings_from_unknown_sensors() {
        let mut body = sample();
        body["payload"]
            .as_array_mut()
            .expect("payload is an array")
            .push(json!({
                "name": "compass",
                "time": 1698501144401773000_i64,
                "values": { "magneticBearing": 91.5, "somethingNew": [1, 2, 3] }
            }));

        let push = parse(body).expect("should parse");

        assert_eq!(push.payload.len(), 2);
        assert_eq!(push.payload[1].name, "compass");
        assert_eq!(push.payload[1].values["magneticBearing"], 91.5);
    }

    #[test]
    fn accepts_decimal_time() {
        let mut body = sample();
        body["payload"][0]["time"] = json!(1698501144401773000.0);

        let push = parse(body).expect("should parse");
        let time = &push.payload[0].time;

        assert_eq!(time.as_i64(), None, "a decimal is not an integer");
        assert!(time.as_f64().is_some());
    }

    #[test]
    fn accuracy_is_optional_per_reading() {
        let mut body = sample();
        let with_accuracy = json!({
            "name": "gyroscope",
            "time": 1698501144401773000_i64,
            "accuracy": 3,
            "values": { "x": 0.0, "y": 0.0, "z": 0.0 }
        });
        body["payload"]
            .as_array_mut()
            .expect("payload is an array")
            .push(with_accuracy);

        let push = parse(body).expect("should parse");

        assert_eq!(push.payload[0].accuracy, None);
        assert_eq!(push.payload[1].accuracy, Some(json!(3)));
    }

    #[test]
    fn leaves_checking_time_and_accuracy_to_map() {
        // A bad value in one reading must not reject the whole push: map skips that reading
        let mut body = sample();
        body["payload"][0]["time"] = json!("soon");
        body["payload"][0]["accuracy"] = json!("high");

        let push = parse(body).expect("should parse");

        assert_eq!(push.payload[0].time, json!("soon"));
        assert_eq!(push.payload[0].accuracy, Some(json!("high")));
    }

    #[test]
    fn missing_time_becomes_null() {
        let mut body = sample();
        remove(&mut body["payload"][0], "time");

        let push = parse(body).expect("should parse");

        assert_eq!(push.payload[0].time, Value::Null);
    }

    #[test]
    fn accepts_empty_payload() {
        let mut body = sample();
        body["payload"] = json!([]);

        let push = parse(body).expect("should parse");

        assert!(push.payload.is_empty());
    }

    // --- rejected ---------------------------------------------------------------

    #[test]
    fn rejects_push_without_session_id() {
        let mut body = sample();
        remove(&mut body, "sessionId");

        let err = parse(body).err().expect("should fail");

        assert!(err.to_string().contains("sessionId"), "wrong error: {err}");
    }

    #[test]
    fn rejects_push_without_payload() {
        let mut body = sample();
        remove(&mut body, "payload");

        let err = parse(body).err().expect("should fail");

        assert!(err.to_string().contains("payload"), "wrong error: {err}");
    }

    #[test]
    fn rejects_an_empty_session_id() {
        let mut body = sample();
        body["sessionId"] = "".into();

        let err = parse(body).err().expect("should fail");

        assert!(
            err.to_string()
                .contains("session_id must be 1-64 characters"),
            "wrong error: {err}"
        );
    }

    #[test]
    fn rejects_a_device_id_over_64_characters() {
        let mut body = sample();
        body["deviceId"] = "d".repeat(65).into();

        let err = parse(body).err().expect("should fail");

        assert!(
            err.to_string()
                .contains("device_id must be 1-64 characters"),
            "wrong error: {err}"
        );
    }
}
