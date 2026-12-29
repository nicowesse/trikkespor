use crate::error::AppError;

pub(super) fn check_id(value: &str, what: &'static str) -> Result<(), AppError> {
    let n = value.chars().count();
    if !(1..=64).contains(&n) {
        return Err(AppError::BadRequest(what));
    }
    Ok(())
}

pub(super) fn check_session_id(session_id: &str) -> Result<(), AppError> {
    check_id(&session_id, "session_id must be 1-64 characters long")
}

pub const MAX_LABEL_CHARS: usize = 200; // CHECK (length(label) <= 200) on sessions

pub(super) fn clean_label(label: Option<String>) -> Result<Option<String>, AppError> {
    let Some(label) = label else {
        return Ok(None);
    };

    let label = label.trim();

    if label.is_empty() {
        return Ok(None);
    }

    if label.chars().count() > MAX_LABEL_CHARS {
        return Err(AppError::BadRequest("label must be at most 200 characters"));
    }

    Ok(Some(label.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The cleaned label, for input that must be accepted. AppError has no Debug, so no `expect`.
    fn cleaned(label: Option<&str>) -> Option<String> {
        match clean_label(label.map(str::to_owned)) {
            Ok(label) => label,
            Err(_) => panic!("{label:?} should be accepted"),
        }
    }

    #[test]
    fn keeps_no_label_as_none() {
        assert_eq!(cleaned(None), None);
    }

    #[test]
    fn keeps_a_normal_label() {
        assert_eq!(
            cleaned(Some("Ljabru → Majorstuen")).as_deref(),
            Some("Ljabru → Majorstuen")
        );
    }

    #[test]
    fn trims_whitespace_at_both_ends() {
        assert_eq!(cleaned(Some("  Line 19\t\n")).as_deref(), Some("Line 19"));
    }

    #[test]
    fn keeps_whitespace_inside_the_label() {
        assert_eq!(
            cleaned(Some("Line  19  north")).as_deref(),
            Some("Line  19  north")
        );
    }

    #[test]
    fn turns_empty_and_blank_labels_into_none() {
        // Sending "" or "   " clears the label, the same as sending null
        for label in ["", " ", "\t\n ", "\u{3000}"] {
            assert_eq!(cleaned(Some(label)), None, "{label:?}");
        }
    }

    #[test]
    fn accepts_exactly_the_maximum_in_characters() {
        // "ø" is 2 bytes, so this is 400 bytes but 200 characters: allowed by the database CHECK
        let label = "ø".repeat(MAX_LABEL_CHARS);

        assert_eq!(cleaned(Some(&label)), Some(label));
    }

    #[test]
    fn rejects_one_character_over_the_maximum() {
        let label = "ø".repeat(MAX_LABEL_CHARS + 1);

        let result = clean_label(Some(label));

        assert!(matches!(
            result,
            Err(AppError::BadRequest(msg)) if msg.contains("200")
        ));
    }

    #[test]
    fn counts_the_length_after_trimming() {
        // Spaces around a full-length label are not part of it, so they must not make it too long
        let label = format!("  {}  ", "a".repeat(MAX_LABEL_CHARS));

        assert_eq!(
            cleaned(Some(&label)).map(|l| l.len()),
            Some(MAX_LABEL_CHARS)
        );
    }
}
