//! Diagnostics for the Log and About screens (src/js/diag.js): facts about the device a web page cannot read, and the app's own system log on Android.
//!
//! What these commands will and will not do:
//!   * They only read. Nothing is written, changed or sent anywhere.
//!   * They run a fixed program with fixed arguments (getprop with names from a list below, logcat for this process, sw_vers). Nothing the page sends ever reaches a
//!     shell or a path.
//!   * They answer with technical facts that every phone or computer of that kind shares (model, OS version, CPU architecture, how many cores) and never with a serial
//!     number, account, advertising ID, host name, user name, address or any path.
//!   * Each fails quietly: a missing program or a refused read gives fewer fields (or an error string for logcat), never a crash.
//! The page treats the answers as untrusted text again (length-capped and scrubbed) before it shows them.

use serde_json::{json, Map, Value};
use std::process::Command;

/// The Android system properties that are read, and the field each one fills. Not one of them identifies a person or a unit.
const ANDROID_PROPS: [(&str, &str); 8] = [
    ("ro.product.model", "model"),
    ("ro.product.manufacturer", "manufacturer"),
    ("ro.build.version.release", "osVersion"),
    ("ro.build.version.sdk", "sdk"),
    ("ro.build.version.security_patch", "securityPatch"),
    ("ro.product.cpu.abilist", "abi"),
    ("ro.build.type", "buildType"),
    ("ro.product.brand", "brand"),
];

const MAX_FIELD: usize = 80;
const MAX_LINE: usize = 600;
const MAX_LOG_LINES: usize = 40;
const MAX_LOGCAT_BYTES: usize = 400_000;

/// A short single line without control characters.
fn clean(s: &str, max: usize) -> String {
    s.chars().filter(|c| !c.is_control()).take(max).collect::<String>().trim().to_string()
}

fn run(program: &str, args: &[&str]) -> Option<String> {
    let out = Command::new(program).args(args).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let s = clean(&String::from_utf8_lossy(&out.stdout), MAX_FIELD);
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

/// `NAME` and `VERSION_ID` out of an os-release file (the Linux distribution, which a web view only half says).
pub fn parse_os_release(text: &str) -> (String, String) {
    // PRETTY_NAME ("Fedora Linux 40 (Workstation Edition)") says more than NAME ("Fedora Linux"), and files list NAME first
    let (mut pretty, mut plain, mut ver) = (String::new(), String::new(), String::new());
    for line in text.lines() {
        let Some((k, v)) = line.split_once('=') else { continue };
        let v = v.trim().trim_matches('"').trim_matches('\'');
        match k.trim() {
            "PRETTY_NAME" => pretty = clean(v, MAX_FIELD),
            "NAME" => plain = clean(v, MAX_FIELD),
            "VERSION_ID" => ver = clean(v, 32),
            _ => {}
        }
    }
    (if pretty.is_empty() { plain } else { pretty }, ver)
}

#[tauri::command]
pub fn diag_native() -> Value {
    let mut o = Map::new();
    o.insert("os".into(), json!(std::env::consts::OS));
    o.insert("arch".into(), json!(std::env::consts::ARCH));
    if let Ok(n) = std::thread::available_parallelism() {
        o.insert("cores".into(), json!(n.get()));
    }
    if cfg!(target_os = "android") {
        for (prop, key) in ANDROID_PROPS {
            if let Some(v) = run("getprop", &[prop]) {
                o.insert(key.into(), json!(v));
            }
        }
        if let Some(Value::String(a)) = o.get("abi").cloned() {
            // the list is "arm64-v8a,armeabi-v7a,armeabi": the first is the one the app runs as
            o.insert("abi".into(), json!(a.split(',').next().unwrap_or("").trim()));
        }
        if let Some(Value::String(s)) = o.get("sdk").cloned() {
            if let Ok(n) = s.trim().parse::<u32>() {
                o.insert("sdk".into(), json!(n));
            }
        }
    } else if cfg!(target_os = "linux") {
        if let Ok(t) = std::fs::read_to_string("/etc/os-release") {
            let (name, ver) = parse_os_release(&t);
            if !name.is_empty() {
                o.insert("osName".into(), json!(name));
            }
            if !ver.is_empty() {
                o.insert("osVersion".into(), json!(ver));
            }
        }
        // which desktop and which display protocol: bug reports on Linux hinge on them (neither names a person)
        let env = |k: &str| std::env::var(k).ok().map(|v| clean(&v, 40)).filter(|v| !v.is_empty());
        let desktop = [env("XDG_CURRENT_DESKTOP"), env("XDG_SESSION_TYPE")].into_iter().flatten().collect::<Vec<_>>().join(" / ");
        if !desktop.is_empty() {
            o.insert("desktop".into(), json!(desktop));
        }
    } else if cfg!(target_os = "macos") {
        if let Some(v) = run("sw_vers", &["-productVersion"]) {
            o.insert("osVersion".into(), json!(v));
        }
    }
    Value::Object(o)
}

/// The last lines this app's own process wrote to Android's system log. `logcat` is how Android lets an app read its own lines (no permission); on any other
/// system there is no logcat and the page is told so.
#[tauri::command]
pub fn diag_logcat(lines: Option<u32>) -> Result<String, String> {
    if !cfg!(target_os = "android") {
        return Err("logcat exists only on Android".into());
    }
    let want = lines.unwrap_or(300).clamp(20, 3000) as usize;
    let pid = std::process::id().to_string();
    let out = Command::new("logcat")
        .args(["-d", "-v", "threadtime", "--pid", pid.as_str()])
        .output()
        .map_err(|e| format!("logcat could not be started: {}", clean(&e.to_string(), 120)))?;
    if !out.status.success() {
        return Err("logcat refused to answer".into());
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let all: Vec<&str> = text.lines().collect();
    let tail = &all[all.len().saturating_sub(want)..];
    let mut joined = tail.join("\n");
    if joined.len() > MAX_LOGCAT_BYTES {
        let mut cut = joined.len() - MAX_LOGCAT_BYTES;
        while !joined.is_char_boundary(cut) {
            cut += 1;
        }
        joined = joined[cut..].to_string();
    }
    Ok(joined)
}

/// Prints log lines (already redacted by the page) to the system log. On Android what a Rust program prints to standard error is collected into logcat under the
/// tag RustStdoutStderr; elsewhere there is nowhere useful to print, so nothing happens.
#[tauri::command]
pub fn diag_log(lines: Vec<String>) {
    if !cfg!(target_os = "android") {
        return;
    }
    for l in lines.iter().take(MAX_LOG_LINES) {
        eprintln!("OpenTick {}", clean(l, MAX_LINE));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn os_release_is_read() {
        let (n, v) = parse_os_release("NAME=\"Fedora Linux\"\nVERSION_ID=40\nPRETTY_NAME=\"Fedora Linux 40 (Workstation Edition)\"\nHOME_URL=\"https://x\"\n");
        assert_eq!(n, "Fedora Linux 40 (Workstation Edition)");
        assert_eq!(v, "40");
        let (n2, v2) = parse_os_release("garbage\n=\n");
        assert!(n2.is_empty() && v2.is_empty());
    }

    #[test]
    fn clean_strips_control_characters_and_caps_length() {
        assert_eq!(clean("a\u{0}b\nc", 10), "abc");
        assert_eq!(clean(&"x".repeat(500), 80).len(), 80);
    }

    #[test]
    fn native_answer_has_no_identifying_keys() {
        let v = diag_native();
        let o = v.as_object().unwrap();
        for k in o.keys() {
            assert!(["os", "arch", "cores", "osName", "osVersion", "desktop", "model", "manufacturer", "sdk", "securityPatch", "abi", "buildType", "brand"].contains(&k.as_str()), "unexpected field {k}");
        }
        assert!(o.contains_key("os") && o.contains_key("arch"));
    }

    #[test]
    fn logcat_is_refused_off_android() {
        if !cfg!(target_os = "android") {
            assert!(diag_logcat(Some(50)).is_err());
        }
    }
}
