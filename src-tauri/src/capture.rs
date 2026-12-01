//! Quick capture on the Mac: a menu-bar icon and a global shortcut (⌃⌥Space)
//! that open a small floating "Quick note" panel over whatever app you're in.
//! The panel itself is the web UI at `index.html#capture`.

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{App, AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const CAPTURE: &str = "capture";

/// Shows the capture panel, creating it the first time.
pub fn show_capture(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(CAPTURE) {
        let _ = w.center();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = w.emit("capture-show", ());
        return;
    }
    let built = WebviewWindowBuilder::new(app, CAPTURE, WebviewUrl::App("index.html#capture".into()))
        .title("Quick note")
        .inner_size(600.0, 124.0)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        .center()
        .focused(true)
        .build();
    match built {
        #[cfg(target_os = "macos")]
        Ok(w) => {
            // Real frosted glass over whatever is behind it, like Spotlight.
            use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};
            let _ = apply_vibrancy(&w, NSVisualEffectMaterial::HudWindow, None, Some(16.0));
        }
        #[cfg(not(target_os = "macos"))]
        Ok(_) => {}
        Err(e) => eprintln!("quick capture window: {e}"),
    }
}

/// Brings the main window forward and optionally asks it to do something.
fn show_main(app: &AppHandle, event: Option<&str>) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        if let Some(e) = event {
            let _ = w.emit(e, ());
        }
    }
}

pub fn setup(app: &mut App) -> tauri::Result<()> {
    let handle = app.handle();

    let quick = MenuItem::with_id(handle, "quick", "Quick Note…", true, Some("Ctrl+Alt+Space"))?;
    let today = MenuItem::with_id(handle, "today", "Today’s Note", true, None::<&str>)?;
    let tasks = MenuItem::with_id(handle, "tasks", "Tasks", true, None::<&str>)?;
    let show = MenuItem::with_id(handle, "show", "Show Inkwell", true, None::<&str>)?;
    let quit = PredefinedMenuItem::quit(handle, Some("Quit Inkwell"))?;
    let sep = PredefinedMenuItem::separator(handle)?;
    let sep2 = PredefinedMenuItem::separator(handle)?;
    let menu = Menu::with_items(handle, &[&quick, &sep, &today, &tasks, &show, &sep2, &quit])?;

    TrayIconBuilder::with_id("inkwell")
        .icon(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .icon_as_template(true)
        .tooltip("Inkwell")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "quick" => show_capture(app),
            "today" => show_main(app, Some("open-today")),
            "tasks" => show_main(app, Some("open-tasks")),
            "show" => show_main(app, None),
            _ => {}
        })
        .build(handle)?;

    let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::Space);
    handle.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(move |app, sc, ev| {
                if sc == &shortcut && ev.state() == ShortcutState::Pressed {
                    show_capture(app);
                }
            })
            .build(),
    )?;
    // Another app may own the shortcut already; the menu-bar item still works.
    if let Err(e) = handle.global_shortcut().register(shortcut) {
        eprintln!("quick capture shortcut: {e}");
    }
    Ok(())
}

/// The capture panel asks for this after saving, so the main window shows the new line.
#[tauri::command]
pub fn capture_saved(app: AppHandle, path: String) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.emit("capture-saved", path);
    }
}

/// Print the page, which includes Save as PDF in the macOS print dialog.
#[tauri::command]
pub fn print_page(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}
