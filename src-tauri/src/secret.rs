//! The operating system's secure store for credentials (tokens, passwords) that OpenTick keeps for a service you connected: macOS and iOS Keychain, Windows Credential
//! Manager, and the Secret Service on Linux (GNOME Keyring, KWallet). The page (src/js/secret.js) asks for them by NAME and never learns where they live.
//!
//! What these commands will and will not do:
//!   * They store, read and delete one text value under a name that must start with "opentick." and use only letters, digits and . _ - : (nothing else reaches the store).
//!   * Values are capped at 64 KB. A value is never logged and never put in an error message.
//!   * Android has no store in this crate (its Keystore needs a Kotlin plugin that this build does not have). There the commands answer "unavailable" and the page keeps
//!     the credentials the way it did before, and says so in Diagnostics.
//!   * Every failure is a short fixed string, so a refused or missing store gives the page something to react to ("unavailable") and nothing to leak.

const SERVICE: &str = "OpenTick";
const MAX_VALUE: usize = 64 * 1024;

/// A name the page may use: "opentick." then letters, digits and . _ - : only, at most 80 characters.
pub fn valid_name(name: &str) -> bool {
    name.len() <= 80 && name.starts_with("opentick.") && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ':'))
}

#[cfg(any(target_os = "windows", target_os = "macos", target_os = "ios", target_os = "linux"))]
mod store {
    use super::{valid_name, MAX_VALUE, SERVICE};
    fn entry(name: &str) -> Result<keyring::Entry, String> {
        if !valid_name(name) {
            return Err("bad-name".into());
        }
        keyring::Entry::new(SERVICE, name).map_err(|_| "unavailable".to_string())
    }
    pub fn get(name: &str) -> Result<Option<String>, String> {
        match entry(name)?.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err("unavailable".into()),
        }
    }
    pub fn set(name: &str, value: &str) -> Result<(), String> {
        if value.len() > MAX_VALUE {
            return Err("too-big".into());
        }
        entry(name)?.set_password(value).map_err(|_| "unavailable".to_string())
    }
    pub fn delete(name: &str) -> Result<(), String> {
        match entry(name)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("unavailable".into()),
        }
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "ios", target_os = "linux")))]
mod store {
    pub fn get(_: &str) -> Result<Option<String>, String> { Err("unavailable".into()) }
    pub fn set(_: &str, _: &str) -> Result<(), String> { Err("unavailable".into()) }
    pub fn delete(_: &str) -> Result<(), String> { Err("unavailable".into()) }
}

/// Is there a store at all, and does it answer? (Writes and removes a throw-away value; the page asks once at start.)
#[tauri::command]
pub fn secret_probe() -> String {
    let n = "opentick.probe";
    match store::set(n, "1").and_then(|_| store::get(n)).and_then(|v| if v.as_deref() == Some("1") { Ok(()) } else { Err("unavailable".into()) }) {
        Ok(()) => { let _ = store::delete(n); "os".into() }
        Err(_) => "unavailable".into(),
    }
}
#[tauri::command]
pub fn secret_get(name: String) -> Result<Option<String>, String> { store::get(&name) }
#[tauri::command]
pub fn secret_set(name: String, value: String) -> Result<(), String> { store::set(&name, &value) }
#[tauri::command]
pub fn secret_delete(name: String) -> Result<(), String> { store::delete(&name) }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_are_confined() {
        assert!(valid_name("opentick.cloud.gdrive"));
        assert!(valid_name("opentick.ntfy:token"));
        assert!(!valid_name("other.cloud"), "only our own names");
        assert!(!valid_name("opentick.a b"), "no spaces");
        assert!(!valid_name("opentick.../etc"), "no slashes");
        assert!(!valid_name(&format!("opentick.{}", "x".repeat(80))), "length is capped");
    }
    #[test]
    fn a_value_that_is_too_big_is_refused_before_it_reaches_the_store() {
        #[cfg(any(target_os = "windows", target_os = "macos", target_os = "ios", target_os = "linux"))]
        assert_eq!(store::set("opentick.big", &"x".repeat(MAX_VALUE + 1)), Err("too-big".to_string()));
    }
    #[test]
    fn a_bad_name_never_reaches_the_store() {
        assert_eq!(secret_get("nope".into()).err().as_deref(), Some(if cfg!(any(target_os = "windows", target_os = "macos", target_os = "ios", target_os = "linux")) { "bad-name" } else { "unavailable" }));
    }
}
