use crate::error::AppError;

pub fn check_id(value: &str, what: &'static str) -> Result<(), AppError> {
    let n = value.chars().count();
    if !(1..=64).contains(&n) {
        return Err(AppError::BadRequest(what));
    }
    Ok(())
}
