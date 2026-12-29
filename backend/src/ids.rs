use serde::{Deserialize, Serialize};

/// A Sensor Logger session id: 1-64 characters, checked when it is read.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(try_from = "String")]
pub struct SessionId(String);

impl TryFrom<String> for SessionId {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        check_len(value, "session_id must be 1-64 characters").map(Self)
    }
}

impl SessionId {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(try_from = "String")]
pub struct DeviceId(String);

impl TryFrom<String> for DeviceId {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        check_len(value, "device_id must be 1-64 characters").map(Self)
    }
}

impl DeviceId {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

fn check_len(value: String, error: &'static str) -> Result<String, &'static str> {
    if (1..=64).contains(&value.chars().count()) {
        Ok(value)
    } else {
        Err(error)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn session(value: &str) -> Result<SessionId, &'static str> {
        SessionId::try_from(value.to_owned())
    }

    #[test]
    fn accepts_1_to_64_characters() {
        for len in [1, 32, 64] {
            let value = "a".repeat(len);

            assert_eq!(session(&value).map(|id| id.as_str().len()), Ok(len));
        }
    }

    #[test]
    fn rejects_empty_and_over_64_characters() {
        for value in [String::new(), "a".repeat(65)] {
            assert_eq!(
                session(&value),
                Err("session_id must be 1-64 characters"),
                "length {}",
                value.len()
            );
        }
    }

    #[test]
    fn counts_characters_not_bytes() {
        // "ø" is 2 bytes: 64 of them are 128 bytes, but still 64 characters
        assert!(session(&"ø".repeat(64)).is_ok());
        assert!(session(&"ø".repeat(65)).is_err());
    }

    #[test]
    fn device_id_has_the_same_rule_and_its_own_message() {
        assert!(DeviceId::try_from("d".repeat(64)).is_ok());
        assert_eq!(
            DeviceId::try_from(String::new()),
            Err("device_id must be 1-64 characters")
        );
    }

    #[test]
    fn checks_the_length_when_reading_json() {
        assert!(serde_json::from_str::<SessionId>(r#""abc""#).is_ok());

        let err = serde_json::from_str::<SessionId>(r#""""#).expect_err("empty id");

        assert!(err.to_string().contains("1-64 characters"), "got: {err}");
    }

    #[test]
    fn writes_json_as_a_plain_string() {
        let id = session("abc").expect("valid");

        assert_eq!(serde_json::to_string(&id).expect("serializes"), r#""abc""#);
    }
}
