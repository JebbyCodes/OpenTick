//! OpenTick's desktop background service (Windows, macOS, Linux).
//!
//! The web page hands over a plan (`bg_set`): the next 14 days of reminders and the next 3 days of lessons, as JSON. This side keeps:
//!   * a tray icon whose menu shows the lesson you are in, the next one and the whole day (the room is its title where the system
//!     allows it, otherwise its tooltip),
//!   * "close to tray": closing the window hides it, and reminders keep coming,
//!   * reminders shown while the window is hidden (while it is open the page shows its own, so nothing appears twice),
//!   * "start when I sign in" (a registry Run key, a LaunchAgent or an XDG autostart entry), starting hidden with `--background`,
//!   * one running copy: starting OpenTick again brings the existing window forward,
//!   * "sync before you quit": when the page has sync set up, closing the window (or Quit in the tray menu) asks the page first, so it can finish
//!     syncing behind a "Syncing…" screen and then exit (`bg_exit_guard`, `bg_quit`). If the page does not answer, the app still exits (see `request_quit`).
//! Only the standard library, serde_json and Tauri are used. Nothing is sent anywhere.
//!
//! One rule keeps the window from freezing: the lock on `Bg::st` is never held while asking the window or the tray for anything. Those calls are
//! answered by the main thread; if it were waiting for the lock at the same moment (closing the window, a new plan arriving) the two would wait for each
//! other for ever. So the background thread only reads and writes the data under the lock and does its window and tray work after letting go of it, and
//! the close handler does not take the lock at all (it reads the atomic flags in `Bg`).

use std::collections::HashSet;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;

const TRAY_ID: &str = "opentick";
const SINGLETON_PORT: u16 = 47931;

/// How long the page gets to say it has started (it answers within a moment unless it is stuck), and how long it may then take to sync.
const QUIT_ANSWER_SECS: u64 = 3;
const QUIT_GRACE_SECS: u64 = 35;

#[derive(Default)]
struct Inner {
    plan: Option<Arc<Value>>,
    done: HashSet<String>,
    fired: Vec<String>,
    tray_on: bool,
    label: String,
    autostart: Option<bool>,
    ticker: bool,
}

#[derive(Default)]
pub struct Bg {
    st: Mutex<Inner>,
    /// closing the window hides it (reminders keep coming). The close handler reads this, so it never has to wait for `st`.
    close: AtomicBool,
    /// the page asked to be told before the app exits (it has sync set up and may have something to send first)
    guard: AtomicBool,
    /// the id of the exit the page was asked about and has not finished with yet (0 = none), and the id it has said it started on
    asked: AtomicU64,
    acked: AtomicU64,
}

fn now_ms() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as f64).unwrap_or(0.0)
}

fn num(v: &Value, k: &str) -> f64 {
    v.get(k).and_then(|x| x.as_f64()).unwrap_or(0.0)
}

fn text(v: &Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string()
}

fn flag(plan: &Value, k: &str, default: bool) -> bool {
    plan.get("cfg").and_then(|c| c.get(k)).and_then(|x| x.as_bool()).unwrap_or(default)
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn window_hidden(app: &AppHandle) -> bool {
    match app.get_webview_window("main") {
        Some(w) => !w.is_visible().unwrap_or(true) || w.is_minimized().unwrap_or(false),
        None => true,
    }
}

/* ---------------- the lesson lines ---------------- */

struct Lsn {
    a: f64,
    b: f64,
    tm: String,
    n: String,
    r: String,
    te: String,
}

fn lessons_today(plan: &Value, now: f64) -> Vec<Lsn> {
    let mut out = Vec::new();
    let days = match plan.get("tl").and_then(|t| t.as_array()) {
        Some(d) => d,
        None => return out,
    };
    // the day that holds "now": the last one that started before it
    let day = days.iter().filter(|d| num(d, "t0") <= now).last();
    if let Some(d) = day {
        if let Some(items) = d.get("items").and_then(|i| i.as_array()) {
            for it in items {
                out.push(Lsn { a: num(it, "as"), b: num(it, "bs"), tm: text(it, "tm"), n: text(it, "n"), r: text(it, "r"), te: text(it, "te") });
            }
        }
    }
    out
}

fn next_after(plan: &Value, now: f64) -> Option<Lsn> {
    let days = plan.get("tl")?.as_array()?;
    let mut best: Option<Lsn> = None;
    for d in days {
        if let Some(items) = d.get("items").and_then(|i| i.as_array()) {
            for it in items {
                let a = num(it, "as");
                if a > now && best.as_ref().map(|b| a < b.a).unwrap_or(true) {
                    best = Some(Lsn { a, b: num(it, "bs"), tm: text(it, "tm"), n: text(it, "n"), r: text(it, "r"), te: text(it, "te") });
                }
            }
        }
    }
    best
}

fn describe(l: &Lsn) -> String {
    let mut s = format!("{}  {}", l.tm, l.n);
    if !l.r.is_empty() {
        s.push_str(&format!(" · {}", l.r));
    }
    if !l.te.is_empty() {
        s.push_str(&format!(" · {}", l.te));
    }
    s
}

/// Rebuilds the tray menu when the current lesson changes.
/// (Called without the lock held: it builds menus, which the main thread has to do for it. `label` says what the menu shows now.)
fn refresh_tray(app: &AppHandle, plan: &Value, label: &mut String) {
    let now = now_ms();
    let today = lessons_today(plan, now);
    let cur = today.iter().find(|l| l.a <= now && now < l.b);
    let nxt = next_after(plan, now);
    let locked = plan.get("locked").and_then(|x| x.as_bool()).unwrap_or(false);

    let mut lines: Vec<String> = Vec::new();
    let mut tip = String::from("OpenTick");
    let mut title = String::new();
    if let Some(c) = cur {
        lines.push(format!("Now  ·  {}", describe(c)));
        tip = format!("Now: {}{}", c.n, if c.r.is_empty() { String::new() } else { format!(" · {}", c.r) });
        title = c.r.clone();
    }
    if let Some(n) = nxt.as_ref() {
        lines.push(format!("Next  ·  {}", describe(n)));
        if cur.is_none() {
            tip = format!("Next: {}{}", n.n, if n.r.is_empty() { String::new() } else { format!(" · {}", n.r) });
            title = n.r.clone();
        }
    }
    if cur.is_none() && nxt.is_none() {
        lines.push(if locked { "Timetable hidden while locked or encrypted (see Settings → Encryption)".to_string() } else { "No lessons coming up".to_string() });
    }
    let sig = format!("{}|{}|{}", lines.join("/"), today.len(), today.iter().map(|l| l.a as i64).sum::<i64>());
    if sig == *label {
        return;
    }
    *label = sig;

    let tray = match app.tray_by_id(TRAY_ID) {
        Some(t) => t,
        None => return,
    };
    let build = || -> tauri::Result<Menu<tauri::Wry>> {
        let menu = Menu::new(app)?;
        for l in &lines {
            menu.append(&MenuItem::new(app, l, false, None::<&str>)?)?;
        }
        if !today.is_empty() {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
            menu.append(&MenuItem::new(app, "Today", false, None::<&str>)?)?;
            for l in &today {
                let mark = if l.a <= now && now < l.b { "▶ " } else { "    " };
                menu.append(&MenuItem::new(app, format!("{}{}", mark, describe(l)), false, None::<&str>)?)?;
            }
        }
        menu.append(&PredefinedMenuItem::separator(app)?)?;
        menu.append(&MenuItem::with_id(app, "open", "Open OpenTick", true, None::<&str>)?)?;
        menu.append(&MenuItem::with_id(app, "quit", "Quit OpenTick", true, None::<&str>)?)?;
        Ok(menu)
    };
    if let Ok(menu) = build() {
        let _ = tray.set_menu(Some(menu));
    }
    let _ = tray.set_tooltip(Some(tip));
    let _ = tray.set_title(if title.is_empty() { None::<String> } else { Some(title) }); // macOS shows it next to the icon
}

fn ensure_tray(app: &AppHandle, inner: &mut Inner, want: bool) {
    if want && !inner.tray_on {
        let menu = match Menu::new(app).and_then(|m| {
            m.append(&MenuItem::with_id(app, "open", "Open OpenTick", true, None::<&str>)?)?;
            m.append(&MenuItem::with_id(app, "quit", "Quit OpenTick", true, None::<&str>)?)?;
            Ok(m)
        }) {
            Ok(m) => m,
            Err(_) => return,
        };
        let mut b = TrayIconBuilder::with_id(TRAY_ID)
            .tooltip("OpenTick")
            .menu(&menu)
            .show_menu_on_left_click(false)
            .on_menu_event(|app, ev| match ev.id().as_ref() {
                "open" => show_main(app),
                "quit" => request_quit(app),
                _ => {}
            })
            .on_tray_icon_event(|tray, ev| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                    show_main(tray.app_handle());
                }
            });
        if let Some(icon) = app.default_window_icon() {
            b = b.icon(icon.clone());
        }
        inner.tray_on = b.build(app).is_ok();
        inner.label.clear();
    } else if !want && inner.tray_on {
        let _ = app.remove_tray_by_id(TRAY_ID);
        inner.tray_on = false;
    }
}

/* ---------------- reminders while the window is hidden ---------------- */

fn tick(app: &AppHandle) {
    let state = app.state::<Bg>();
    let hidden = window_hidden(app); // asks the window, so it is done before the lock is taken (see the note at the top)
    let mut to_show: Vec<(String, String)> = Vec::new();
    let (plan, tray_on, label) = {
        let mut g = match state.st.lock() {
            Ok(g) => g,
            Err(_) => return,
        };
        let now = now_ms();
        let on = g.plan.as_ref().map(|p| flag(p, "on", true)).unwrap_or(false);
        if on && hidden {
            let mut hits: Vec<(String, String, String)> = Vec::new();
            if let Some(rem) = g.plan.as_ref().and_then(|p| p.get("rem")).and_then(|r| r.as_array()) {
                for r in rem {
                    let k = text(r, "k");
                    if g.done.contains(&k) || num(r, "at") > now || num(r, "exp") < now {
                        continue;
                    }
                    hits.push((k, text(r, "t"), text(r, "b")));
                }
            }
            for (k, t, b) in hits {
                g.done.insert(k.clone());
                g.fired.push(k);
                to_show.push((t, b));
            }
        }
        if g.done.len() > 800 {
            g.done.clear();
        }
        (g.plan.clone(), g.tray_on, g.label.clone())
    };
    // the tray menu: built with the lock let go of, and only remembered if no new plan arrived meanwhile (a new plan clears the label, so the next tick rebuilds)
    if tray_on {
        if let Some(plan) = plan {
            let mut now_label = label.clone();
            refresh_tray(app, &plan, &mut now_label);
            if now_label != label {
                if let Ok(mut g) = state.st.lock() {
                    if g.label == label {
                        g.label = now_label;
                    }
                }
            }
        }
    }
    for (t, b) in to_show {
        let _ = app.notification().builder().title(t).body(b).show();
    }
}

/* ---------------- commands the page calls ---------------- */

#[tauri::command]
pub fn bg_set(app: AppHandle, state: State<'_, Bg>, plan: String) -> Result<(), String> {
    let v: Value = serde_json::from_str(&plan).map_err(|e| e.to_string())?;
    let on = flag(&v, "on", true);
    let want_tray = on && (flag(&v, "tray", true) || flag(&v, "autostart", false) || flag(&v, "close", false));
    let autostart = on && flag(&v, "autostart", false);
    let close = on && flag(&v, "close", false);
    let spawn;
    {
        let mut g = state.st.lock().map_err(|_| "busy".to_string())?;
        g.plan = Some(Arc::new(v));
        ensure_tray(&app, &mut g, want_tray);
        state.close.store(close && g.tray_on, Ordering::SeqCst); // never hide the window when there is no tray to bring it back from
        if g.autostart != Some(autostart) {
            let _ = set_autostart(autostart);
            g.autostart = Some(autostart);
        }
        g.label.clear();
        spawn = !g.ticker;
        g.ticker = true;
    }
    if spawn {
        let handle = app.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_secs(15));
            tick(&handle);
        });
    }
    tick(&app);
    Ok(())
}

/// The reminders shown here, so the page can mark them as shown.
#[tauri::command]
pub fn bg_take_fired(state: State<'_, Bg>) -> Vec<String> {
    match state.st.lock() {
        Ok(mut g) => std::mem::take(&mut g.fired),
        Err(_) => Vec::new(),
    }
}

/* ---------------- window and process ---------------- */

pub fn on_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
        if window.label() != "main" {
            return;
        }
        // (only atomic flags are read here: this runs on the main thread, which must never wait for the background thread)
        let state = window.app_handle().state::<Bg>();
        if state.close.load(Ordering::SeqCst) {
            api.prevent_close();
            let _ = window.hide();
        } else if state.guard.load(Ordering::SeqCst) {
            api.prevent_close();
            request_quit(window.app_handle());
        }
    }
}

/// Exit, but let the page finish first when it asked to (it may have changes to sync). The page answers with `bg_quit`, or `bg_exit_cancel` if
/// the person chose to stay. A page that never answers (stuck, or not loaded) cannot keep the app open: it exits after a few seconds.
pub fn request_quit(app: &AppHandle) {
    let state = app.state::<Bg>();
    if state.guard.load(Ordering::SeqCst) && app.get_webview_window("main").is_some() {
        let id = (now_ms() as u64) | 1; // never 0
        state.asked.store(id, Ordering::SeqCst);
        show_main(app); // the "Syncing…" screen is on the page, so the window has to be there to be seen
        if app.emit_to("main", "opentick-quit-asked", id).is_ok() {
            let handle = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(QUIT_ANSWER_SECS));
                let st = handle.state::<Bg>();
                if st.asked.load(Ordering::SeqCst) == id && st.acked.load(Ordering::SeqCst) != id {
                    handle.exit(0); // nobody is listening
                    return;
                }
                std::thread::sleep(Duration::from_secs(QUIT_GRACE_SECS - QUIT_ANSWER_SECS));
                if handle.state::<Bg>().asked.load(Ordering::SeqCst) == id {
                    handle.exit(0); // it started and never finished
                }
            });
            return;
        }
    }
    app.exit(0);
}

/// The page says whether it wants to be asked before the app exits (true while sync is set up).
#[tauri::command]
pub fn bg_exit_guard(state: State<'_, Bg>, on: bool) {
    state.guard.store(on, Ordering::SeqCst);
}

/// The page got the question (`id` is the number it was sent with): it is working on it, so the long wait starts.
#[tauri::command]
pub fn bg_exit_ack(state: State<'_, Bg>, id: u64) {
    state.acked.store(id, Ordering::SeqCst);
}

/// The page is finished (everything is sent, or it gave up waiting): exit now.
#[tauri::command]
pub fn bg_quit(app: AppHandle) {
    app.exit(0);
}

/// The person chose to stay: the exit that was asked about is forgotten.
#[tauri::command]
pub fn bg_exit_cancel(state: State<'_, Bg>) {
    state.asked.store(0, Ordering::SeqCst);
}

/// Runs once at start-up: hide the window when started with --background, and keep a single copy running.
pub fn setup(app: &AppHandle) {
    if let Some(p) = app.try_state::<crate::link::Pending>() {
        crate::link::from_args(app, &p); // a link this copy was started with (it is kept until the page asks)
    }
    if std::env::args().any(|a| a == "--background") && !std::env::args().any(|a| crate::link::accept(&a)) {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.hide();
        }
    }
    singleton(app.clone());
}

fn singleton(app: AppHandle) {
    match TcpListener::bind(("127.0.0.1", SINGLETON_PORT)) {
        Ok(listener) => {
            std::thread::spawn(move || {
                for stream in listener.incoming().flatten() {
                    let mut s = stream;
                    let _ = s.set_read_timeout(Some(Duration::from_millis(500)));
                    // one line: "opentick-show" or "opentick-link <url>"
                    let mut buf = vec![0u8; crate::link::MAX_LEN + 64];
                    let mut n = 0;
                    while n < buf.len() {
                        match s.read(&mut buf[n..]) {
                            Ok(0) | Err(_) => break,
                            Ok(k) => {
                                n += k;
                                if buf[..n].contains(&b'\n') {
                                    break;
                                }
                            }
                        }
                    }
                    let line = String::from_utf8_lossy(&buf[..n]).trim_end_matches('\n').to_string();
                    if line == "opentick-show" {
                        let _ = s.write_all(b"opentick-ok\n");
                        show_main(&app);
                    } else if let Some(url) = line.strip_prefix("opentick-link ") {
                        if crate::link::accept(url) {
                            let _ = s.write_all(b"opentick-ok\n");
                            if let Some(p) = app.try_state::<crate::link::Pending>() {
                                crate::link::push(&app, &p, url);
                            }
                        }
                    }
                }
            });
        }
        Err(_) => {
            // the port is taken: ask whoever has it to show its window. If it answers like OpenTick, this copy is not needed.
            if let Ok(mut s) = TcpStream::connect_timeout(&std::net::SocketAddr::from(([127, 0, 0, 1], SINGLETON_PORT)), Duration::from_millis(400)) {
                let _ = s.set_read_timeout(Some(Duration::from_millis(600)));
                // started with a link (opentick://…)? pass it on; otherwise just ask the running copy to show itself
                let msg = match std::env::args().skip(1).find(|a| crate::link::accept(a)) {
                    Some(u) => format!("opentick-link {}\n", u.trim()),
                    None => "opentick-show\n".to_string(),
                };
                if s.write_all(msg.as_bytes()).is_ok() {
                    let mut buf = [0u8; 16];
                    let n = s.read(&mut buf).unwrap_or(0);
                    if &buf[..n] == b"opentick-ok\n" {
                        std::process::exit(0);
                    }
                }
            }
        }
    }
}

/* ---------------- start when I sign in ---------------- */

fn exe_path() -> Result<String, String> {
    if let Ok(a) = std::env::var("APPIMAGE") {
        if !a.is_empty() {
            return Ok(a); // an AppImage runs from a temporary mount; the file itself is what to start
        }
    }
    std::env::current_exe().map(|p| p.to_string_lossy().to_string()).map_err(|e| e.to_string())
}

#[cfg(target_os = "linux")]
fn set_autostart(on: bool) -> Result<(), String> {
    let base = match std::env::var("XDG_CONFIG_HOME") {
        Ok(x) if !x.is_empty() => std::path::PathBuf::from(x),
        _ => std::path::PathBuf::from(std::env::var("HOME").map_err(|e| e.to_string())?).join(".config"),
    };
    let dir = base.join("autostart");
    let file = dir.join("opentick.desktop");
    if on {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let body = format!(
            "[Desktop Entry]\nType=Application\nName=OpenTick\nComment=Reminders and timetable in the background\nExec=\"{}\" --background\nTerminal=false\nX-GNOME-Autostart-enabled=true\n",
            exe_path()?
        );
        std::fs::write(&file, body).map_err(|e| e.to_string())
    } else {
        let _ = std::fs::remove_file(&file);
        Ok(())
    }
}

#[cfg(target_os = "macos")]
fn set_autostart(on: bool) -> Result<(), String> {
    let home = std::env::var("HOME").map_err(|e| e.to_string())?;
    let dir = std::path::PathBuf::from(home).join("Library").join("LaunchAgents");
    let file = dir.join("com.opentick.app.plist");
    if on {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let body = format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict><key>Label</key><string>com.opentick.app</string><key>ProgramArguments</key><array><string>{}</string><string>--background</string></array><key>RunAtLoad</key><true/></dict></plist>\n",
            exe_path()?
        );
        std::fs::write(&file, body).map_err(|e| e.to_string())
    } else {
        let _ = std::fs::remove_file(&file);
        Ok(())
    }
}

#[cfg(target_os = "windows")]
fn set_autostart(on: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    let key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    let mut cmd = std::process::Command::new("reg");
    if on {
        let value = format!("\"{}\" --background", exe_path()?);
        cmd.args(["add", key, "/v", "OpenTick", "/t", "REG_SZ", "/d", value.as_str(), "/f"]);
    } else {
        cmd.args(["delete", key, "/v", "OpenTick", "/f"]);
    }
    cmd.creation_flags(NO_WINDOW).output().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
fn set_autostart(_on: bool) -> Result<(), String> {
    Ok(())
}

/* ---------------- opentick:// links (the OpenTick Bridge) ---------------- */

/// What a desktop entry that opens opentick:// links looks like (Linux). `%` and `"` in the path are escaped as the format requires.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn link_desktop_entry(exe: &str) -> String {
    let q = exe.replace('\\', "\\\\").replace('"', "\\\"").replace('%', "%%").replace('$', "\\$").replace('`', "\\`");
    format!("[Desktop Entry]\nType=Application\nName=OpenTick links\nExec=\"{}\" %u\nTerminal=false\nNoDisplay=true\nMimeType=x-scheme-handler/opentick;\n", q)
}

/// The `reg` calls that register (or remove) the opentick: scheme for the current Windows user.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn link_reg_calls(exe: &str, on: bool) -> Vec<Vec<String>> {
    let root = r"HKCU\Software\Classes\opentick".to_string();
    let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<String>>();
    if !on {
        return vec![s(&["delete", root.as_str(), "/f"])];
    }
    let cmd = format!("\"{}\" \"%1\"", exe);
    vec![
        s(&["add", root.as_str(), "/ve", "/d", "URL:OpenTick", "/f"]),
        s(&["add", root.as_str(), "/v", "URL Protocol", "/d", "", "/f"]),
        vec!["add".to_string(), format!("{}\\shell\\open\\command", root), "/ve".to_string(), "/d".to_string(), cmd, "/f".to_string()],
    ]
}

/// Registers (or removes) opentick:// for this user, so a link from another app starts OpenTick. The page calls it when integrations
/// are switched on or off. (macOS and iOS declare the scheme in Info.plist; Android in its manifest; a .deb in its desktop entry.)
#[tauri::command]
pub fn link_scheme(on: bool) -> Result<(), String> {
    set_link_scheme(on)
}

#[cfg(target_os = "linux")]
fn set_link_scheme(on: bool) -> Result<(), String> {
    let base = match std::env::var("XDG_DATA_HOME") {
        Ok(x) if !x.is_empty() => std::path::PathBuf::from(x),
        _ => std::path::PathBuf::from(std::env::var("HOME").map_err(|e| e.to_string())?).join(".local").join("share"),
    };
    let dir = base.join("applications");
    let file = dir.join("opentick-link.desktop");
    if on {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        std::fs::write(&file, link_desktop_entry(&exe_path()?)).map_err(|e| e.to_string())?;
        let _ = std::process::Command::new("xdg-mime").args(["default", "opentick-link.desktop", "x-scheme-handler/opentick"]).output();
    } else {
        let _ = std::fs::remove_file(&file);
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn set_link_scheme(on: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    for args in link_reg_calls(&exe_path()?, on) {
        std::process::Command::new("reg").args(&args).creation_flags(NO_WINDOW).output().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
fn set_link_scheme(_on: bool) -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod link_tests {
    use super::*;
    #[test]
    fn desktop_entry_escapes_the_path() {
        let e = link_desktop_entry("/opt/Open Tick/100%/ot\"x");
        assert!(e.contains("Exec=\"/opt/Open Tick/100%%/ot\\\"x\" %u"), "{}", e);
        assert!(e.contains("MimeType=x-scheme-handler/opentick;"));
    }
    #[test]
    fn windows_calls_add_and_remove() {
        let on = link_reg_calls(r"C:\Apps\OpenTick\opentick.exe", true);
        assert_eq!(on.len(), 3);
        assert!(on[2][1].ends_with(r"opentick\shell\open\command"));
        assert_eq!(on[2][4], "\"C:\\Apps\\OpenTick\\opentick.exe\" \"%1\"");
        assert_eq!(link_reg_calls("x", false), vec![vec!["delete".to_string(), r"HKCU\Software\Classes\opentick".to_string(), "/f".to_string()]]);
    }
}
