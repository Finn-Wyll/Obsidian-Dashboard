//! The menu bar. Tauri's default menu binds ⌘W to Close Window; here ⌘W closes
//! a tab, and every item sends its command to the page as a "menu" event.

use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, Runtime};

fn item<R: Runtime>(app: &AppHandle<R>, id: &str, label: &str, accel: Option<&str>) -> tauri::Result<MenuItem<R>> {
    MenuItem::with_id(app, format!("cmd:{id}"), label, true, accel)
}

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let sep = || PredefinedMenuItem::separator(app);

    let app_menu = Submenu::with_items(
        app,
        "Inkwell",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("About Inkwell"), Some(AboutMetadata::default()))?,
            &sep()?,
            &item(app, "settings", "Settings…", Some("CmdOrCtrl+,"))?,
            &sep()?,
            &PredefinedMenuItem::services(app, None)?,
            &sep()?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &sep()?,
            &PredefinedMenuItem::quit(app, None)?,
        ],
    )?;

    let file = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &item(app, "new-page", "New Page", Some("CmdOrCtrl+N"))?,
            &item(app, "new-from-template", "New Page from Template…", Some("CmdOrCtrl+Shift+N"))?,
            &item(app, "new-tab", "New Tab", Some("CmdOrCtrl+T"))?,
            &item(app, "today", "Today’s Note", Some("CmdOrCtrl+D"))?,
            &sep()?,
            &item(app, "palette", "Open Page…", Some("CmdOrCtrl+O"))?,
            &item(app, "move", "Move Page To…", Some("CmdOrCtrl+Shift+M"))?,
            &sep()?,
            &item(app, "close-tab", "Close Tab", Some("CmdOrCtrl+W"))?,
            &item(app, "reopen-tab", "Reopen Closed Tab", Some("CmdOrCtrl+Shift+T"))?,
            &sep()?,
            &item(app, "print", "Print or Save as PDF…", Some("CmdOrCtrl+P"))?,
        ],
    )?;

    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &sep()?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
            &sep()?,
            &item(app, "find", "Find in Page", Some("CmdOrCtrl+F"))?,
        ],
    )?;

    let view = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &item(app, "sidebar", "Toggle Sidebar", Some("CmdOrCtrl+Backslash"))?,
            &item(app, "split", "Split Right", Some("CmdOrCtrl+Shift+Backslash"))?,
            &item(app, "focus", "Focus Mode", Some("CmdOrCtrl+Shift+F"))?,
            &sep()?,
            &item(app, "tasks", "Tasks", Some("CmdOrCtrl+L"))?,
            &item(app, "templates", "Templates", None)?,
            &item(app, "graph", "Graph", Some("CmdOrCtrl+G"))?,
            &sep()?,
            &item(app, "back", "Back", Some("CmdOrCtrl+BracketLeft"))?,
            &item(app, "forward", "Forward", Some("CmdOrCtrl+BracketRight"))?,
            &sep()?,
            &PredefinedMenuItem::fullscreen(app, None)?,
        ],
    )?;

    let window = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, Some("Zoom"))?,
            &sep()?,
            &item(app, "prev-tab", "Show Previous Tab", Some("CmdOrCtrl+Shift+BracketLeft"))?,
            &item(app, "next-tab", "Show Next Tab", Some("CmdOrCtrl+Shift+BracketRight"))?,
            &sep()?,
            &PredefinedMenuItem::close_window(app, Some("Close Window"))?,
        ],
    )?;

    Menu::with_items(app, &[&app_menu, &file, &edit, &view, &window])
}

/// Sends a menu command to the main window.
pub fn handle<R: Runtime>(app: &AppHandle<R>, id: &str) {
    if let Some(cmd) = id.strip_prefix("cmd:") {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.emit("menu", cmd.to_string());
        }
    }
}
