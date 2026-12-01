//! Native side of Inkwell.
//!
//! A vault is just a folder of Markdown files, so most work here is plain file
//! I/O scoped to the vault root. On top of that we:
//! - discover the vaults Obsidian already knows about (its `obsidian.json`),
//! - watch the vault so edits made in Obsidian show up live,
//! - shell out to the official `obsidian` CLI (link-safe rename/move/delete,
//!   open in Obsidian) and to Obsidian Headless `ob` (Sync), when installed.

#[cfg(desktop)]
mod capture;
#[cfg(desktop)]
mod menu;

use serde::Serialize;
use std::{
    fs,
    io::Read,
    path::{Component, Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Manager, State};

type CmdResult<T> = Result<T, String>;

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

// ---------------------------------------------------------------------------
// Paths

/// Join a vault-relative path onto the root, refusing anything that escapes it.
fn resolve(root: &str, rel: &str) -> CmdResult<PathBuf> {
    let rel_path = Path::new(rel);
    for c in rel_path.components() {
        match c {
            Component::Normal(_) | Component::CurDir => {}
            _ => return Err(format!("Path escapes the vault: {rel}")),
        }
    }
    Ok(Path::new(root).join(rel_path))
}

fn rel_string(root: &Path, p: &Path) -> String {
    p.strip_prefix(root)
        .unwrap_or(p)
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join("/")
}

fn mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn is_hidden(name: &str) -> bool {
    name.starts_with('.')
}

// ---------------------------------------------------------------------------
// Vault discovery

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct VaultInfo {
    id: String,
    name: String,
    path: String,
    last_opened: Option<u64>,
}

fn obsidian_config_files() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(cfg) = dirs::config_dir() {
        out.push(cfg.join("obsidian").join("obsidian.json"));
    }
    if let Some(home) = dirs::home_dir() {
        // Flatpak and Snap installs on Linux.
        out.push(home.join(".var/app/md.obsidian.Obsidian/config/obsidian/obsidian.json"));
        out.push(home.join("snap/obsidian/current/.config/obsidian/obsidian.json"));
    }
    out
}

fn vault_info(path: &Path, id: String, last_opened: Option<u64>) -> VaultInfo {
    VaultInfo {
        id,
        name: path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.to_string_lossy().into_owned()),
        path: path.to_string_lossy().into_owned(),
        last_opened,
    }
}

#[tauri::command]
fn known_vaults(app: tauri::AppHandle) -> Vec<VaultInfo> {
    let mut vaults: Vec<VaultInfo> = Vec::new();
    // On iPhone and iPad, vaults created inside Inkwell live in its Documents
    // folder (visible in the Files app under "On My iPhone > Inkwell").
    #[cfg(mobile)]
    if let Ok(docs) = app.path().document_dir() {
        if let Ok(entries) = fs::read_dir(&docs) {
            for e in entries.flatten() {
                let p = e.path();
                let name = e.file_name().to_string_lossy().into_owned();
                if p.is_dir() && !is_hidden(&name) {
                    vaults.push(vault_info(&p, p.to_string_lossy().into_owned(), None));
                }
            }
        }
    }
    #[cfg(desktop)]
    let _ = &app;
    for file in obsidian_config_files() {
        let Ok(text) = fs::read_to_string(&file) else { continue };
        let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
        let Some(map) = json.get("vaults").and_then(|v| v.as_object()) else { continue };
        for (id, v) in map {
            let Some(path) = v.get("path").and_then(|p| p.as_str()) else { continue };
            let p = PathBuf::from(path);
            if !p.is_dir() || vaults.iter().any(|x| x.path == path) {
                continue;
            }
            vaults.push(vault_info(&p, id.clone(), v.get("ts").and_then(|t| t.as_u64())));
        }
    }
    vaults.sort_by(|a, b| b.last_opened.cmp(&a.last_opened));
    vaults
}

fn allow_assets(app: &tauri::AppHandle, root: &Path) {
    // Lets the webview show images and attachments from this vault.
    let _ = app.asset_protocol_scope().allow_directory(root, true);
}

#[tauri::command]
fn open_vault(app: tauri::AppHandle, path: String) -> CmdResult<VaultInfo> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Err(format!("Folder not found: {path}"));
    }
    // Any folder opened here becomes a real Obsidian vault.
    make_obsidian_vault(&p);
    allow_assets(&app, &p);
    Ok(vault_info(&p, path.clone(), None))
}

/// Makes a folder an Obsidian vault: gives it the `.obsidian` settings folder
/// Obsidian looks for (if it has none yet; existing settings are never
/// touched) and, on the Mac, adds it to Obsidian's vault list. Neither step
/// stops the folder from opening if it fails (a read-only folder, say).
fn make_obsidian_vault(root: &Path) {
    let config = root.join(".obsidian");
    if !config.exists() && fs::create_dir_all(&config).is_ok() {
        let _ = fs::write(config.join("app.json"), "{}\n");
    }
    #[cfg(desktop)]
    if let Err(e) = register_with_obsidian(root) {
        eprintln!("Couldn't add {} to Obsidian's vault list: {e}", root.display());
    }
}

/// Adds a folder to Obsidian's own vault list (`obsidian.json`), so it shows
/// up in Obsidian's vault switcher like any vault Obsidian created itself.
/// Existing entries are kept as they are; the file is written atomically.
#[cfg(desktop)]
fn register_with_obsidian(root: &Path) -> CmdResult<()> {
    use std::hash::{Hash, Hasher};
    let file = dirs::config_dir().ok_or("No config directory")?.join("obsidian").join("obsidian.json");
    let mut json: serde_json::Value = fs::read_to_string(&file)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    if !json.is_object() {
        return Err("Obsidian's vault list isn't in the expected format; left it untouched.".into());
    }
    let path = root.to_string_lossy().into_owned();
    let vaults = json
        .as_object_mut()
        .unwrap()
        .entry("vaults")
        .or_insert_with(|| serde_json::json!({}));
    let Some(map) = vaults.as_object_mut() else {
        return Err("Obsidian's vault list isn't in the expected format; left it untouched.".into());
    };
    if map.values().any(|v| v.get("path").and_then(|p| p.as_str()) == Some(path.as_str())) {
        return Ok(());
    }
    // Obsidian uses 16 hex characters as vault ids.
    let mut h = std::collections::hash_map::DefaultHasher::new();
    path.hash(&mut h);
    SystemTime::now().hash(&mut h);
    let id = format!("{:016x}", h.finish());
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    map.insert(id, serde_json::json!({ "path": path, "ts": ts }));
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(err)?;
    }
    let tmp = file.with_extension("json.inkwell-tmp");
    fs::write(&tmp, serde_json::to_string(&json).map_err(err)?).map_err(err)?;
    fs::rename(&tmp, &file).map_err(err)
}

#[tauri::command]
fn create_vault(app: tauri::AppHandle, parent: String, name: String) -> CmdResult<VaultInfo> {
    let name = name.trim();
    if name.is_empty() || name.contains(['/', '\\']) {
        return Err("Choose a vault name without slashes.".into());
    }
    let parent = if parent.is_empty() {
        app.path().document_dir().map_err(err)?
    } else {
        PathBuf::from(parent)
    };
    let root = parent.join(name);
    if root.exists() {
        return Err(format!("A folder named “{name}” already exists there."));
    }
    fs::create_dir_all(root.join(".obsidian")).map_err(err)?;
    fs::write(root.join(".obsidian").join("app.json"), "{}\n").map_err(err)?;
    allow_assets(&app, &root);
    // Make it a real Obsidian vault: listed in Obsidian's vault switcher.
    make_obsidian_vault(&root);
    let path = root.to_string_lossy().into_owned();
    Ok(vault_info(&root, path, None))
}

// ---------------------------------------------------------------------------
// Files

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileEntry {
    path: String,
    name: String,
    kind: &'static str,
    mtime: u64,
    size: u64,
}

#[tauri::command]
async fn list_files(root: String) -> CmdResult<Vec<FileEntry>> {
    tauri::async_runtime::spawn_blocking(move || {
        let root_path = PathBuf::from(&root);
        let mut out = Vec::new();
        let walker = walkdir::WalkDir::new(&root_path)
            .min_depth(1)
            .into_iter()
            .filter_entry(|e| !is_hidden(&e.file_name().to_string_lossy()));
        for entry in walker.flatten() {
            let Ok(meta) = entry.metadata() else { continue };
            out.push(FileEntry {
                path: rel_string(&root_path, entry.path()),
                name: entry.file_name().to_string_lossy().into_owned(),
                kind: if meta.is_dir() { "folder" } else { "file" },
                mtime: mtime_ms(&meta),
                size: meta.len(),
            });
        }
        Ok(out)
    })
    .await
    .map_err(err)?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NoteContent {
    path: String,
    content: String,
    mtime: u64,
}

/// Every Markdown and Base file in the vault, for the link index and search.
#[tauri::command]
async fn read_notes(root: String) -> CmdResult<Vec<NoteContent>> {
    tauri::async_runtime::spawn_blocking(move || {
        let root_path = PathBuf::from(&root);
        let mut out = Vec::new();
        let walker = walkdir::WalkDir::new(&root_path)
            .min_depth(1)
            .into_iter()
            .filter_entry(|e| !is_hidden(&e.file_name().to_string_lossy()));
        for entry in walker.flatten() {
            let p = entry.path();
            let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
            if ext != "md" && ext != "base" {
                continue;
            }
            let Ok(meta) = entry.metadata() else { continue };
            if meta.len() > 4 * 1024 * 1024 {
                continue;
            }
            let Ok(content) = fs::read_to_string(p) else { continue };
            out.push(NoteContent { path: rel_string(&root_path, p), content, mtime: mtime_ms(&meta) });
        }
        Ok(out)
    })
    .await
    .map_err(err)?
}

#[tauri::command]
fn read_text(root: String, path: String) -> CmdResult<String> {
    fs::read_to_string(resolve(&root, &path)?).map_err(err)
}

/// Atomic write: a crash mid-save never leaves a half-written note.
#[tauri::command]
fn write_text(root: String, path: String, content: String) -> CmdResult<u64> {
    let target = resolve(&root, &path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    let tmp = target.with_file_name(format!(
        ".{}.inkwell-tmp",
        target.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
    ));
    fs::write(&tmp, content.as_bytes()).map_err(err)?;
    fs::rename(&tmp, &target).map_err(err)?;
    Ok(fs::metadata(&target).map(|m| mtime_ms(&m)).unwrap_or(0))
}

#[tauri::command]
fn create_folder(root: String, path: String) -> CmdResult<()> {
    fs::create_dir_all(resolve(&root, &path)?).map_err(err)
}

#[tauri::command]
fn rename_path(root: String, from: String, to: String) -> CmdResult<()> {
    let src = resolve(&root, &from)?;
    let dst = resolve(&root, &to)?;
    if dst.exists() && src.to_string_lossy().to_lowercase() != dst.to_string_lossy().to_lowercase() {
        return Err(format!("“{to}” already exists."));
    }
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    fs::rename(src, dst).map_err(err)
}

/// Same behaviour as Obsidian's "Move to Obsidian trash": `<vault>/.trash`.
/// Returns the trash-relative path so the move can be undone.
#[tauri::command]
fn trash_path(root: String, path: String) -> CmdResult<String> {
    let src = resolve(&root, &path)?;
    let trash = PathBuf::from(&root).join(".trash");
    fs::create_dir_all(&trash).map_err(err)?;
    let name = src.file_name().ok_or("Nothing to delete")?.to_string_lossy().into_owned();
    let mut dst = trash.join(&name);
    let mut n = 1;
    while dst.exists() {
        let (stem, ext) = match name.rsplit_once('.') {
            Some((s, e)) if !s.is_empty() => (s.to_string(), format!(".{e}")),
            _ => (name.clone(), String::new()),
        };
        dst = trash.join(format!("{stem} {n}{ext}"));
        n += 1;
    }
    fs::rename(&src, &dst).map_err(err)?;
    Ok(rel_string(Path::new(&root), &dst))
}

#[tauri::command]
fn copy_into(root: String, source: String, path: String) -> CmdResult<()> {
    let dst = resolve(&root, &path)?;
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    fs::copy(source, dst).map(|_| ()).map_err(err)
}

#[tauri::command]
fn write_binary(root: String, path: String, bytes: Vec<u8>) -> CmdResult<()> {
    let dst = resolve(&root, &path)?;
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    fs::write(dst, bytes).map_err(err)
}

/// Export: asks where to save with the system Save panel, then writes the file.
/// The path never comes from the webview, so a page can't write anywhere else.
/// Returns false when the user cancels.
#[cfg(desktop)]
#[tauri::command]
async fn save_export(app: tauri::AppHandle, name: String, bytes: Vec<u8>) -> CmdResult<bool> {
    use tauri_plugin_dialog::DialogExt;
    let ext = Path::new(&name).extension().and_then(|e| e.to_str()).unwrap_or("").to_string();
    let mut dialog = app.dialog().file().set_file_name(&name);
    if !ext.is_empty() {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext.as_str()]);
    }
    let Some(picked) = dialog.blocking_save_file() else {
        return Ok(false);
    };
    let path = picked.into_path().map_err(err)?;
    fs::write(path, bytes).map_err(err)?;
    Ok(true)
}

/// On iPhone and iPad exports go through the share sheet in the webview instead.
#[cfg(mobile)]
#[tauri::command]
async fn save_export(_name: String, _bytes: Vec<u8>) -> CmdResult<bool> {
    Err("Use the share sheet to export on this device.".into())
}

/// Writes a settings file in the vault's `.obsidian` folder (bookmarks.json).
/// Only plain file names: nothing outside `.obsidian`.
#[tauri::command]
fn write_config(root: String, name: String, content: String) -> CmdResult<()> {
    if name.is_empty() || name.contains(['/', '\\']) || name.starts_with('.') {
        return Err("Invalid settings file name".into());
    }
    let dir = PathBuf::from(&root).join(".obsidian");
    fs::create_dir_all(&dir).map_err(err)?;
    let target = dir.join(&name);
    let tmp = dir.join(format!(".{name}.inkwell-tmp"));
    fs::write(&tmp, content).map_err(err)?;
    fs::rename(&tmp, &target).map_err(err)
}

/// Reads a file from the vault's `.obsidian` folder (graph.json, app.json, …).
#[tauri::command]
fn read_config(root: String, name: String) -> Option<String> {
    if name.contains(['/', '\\']) {
        return None;
    }
    fs::read_to_string(PathBuf::from(root).join(".obsidian").join(name)).ok()
}

// ---------------------------------------------------------------------------
// Watching

#[cfg(desktop)]
#[derive(Default)]
struct WatchState(Mutex<Option<notify::RecommendedWatcher>>);
#[cfg(mobile)]
#[derive(Default)]
struct WatchState;

/// iOS has no cheap recursive watcher for other apps' folders; the app
/// rescans when it comes to the foreground and on pull-to-refresh instead.
#[cfg(mobile)]
#[tauri::command]
fn watch_vault(_app: tauri::AppHandle, _state: State<WatchState>, _root: String) -> CmdResult<()> {
    Ok(())
}

#[cfg(desktop)]
#[tauri::command]
fn watch_vault(app: tauri::AppHandle, state: State<WatchState>, root: String) -> CmdResult<()> {
    use notify::{RecursiveMode, Watcher};
    let root_path = PathBuf::from(&root);
    let (tx, rx) = std::sync::mpsc::channel::<notify::Result<notify::Event>>();
    let mut watcher = notify::recommended_watcher(tx).map_err(err)?;
    watcher.watch(&root_path, RecursiveMode::Recursive).map_err(err)?;
    *state.0.lock().unwrap() = Some(watcher);

    // Coalesce bursts of events (editors save in several steps) into one emit.
    std::thread::spawn(move || {
        let mut pending: Vec<String> = Vec::new();
        loop {
            match rx.recv_timeout(Duration::from_millis(180)) {
                Ok(Ok(event)) => {
                    for p in event.paths {
                        let rel = rel_string(&root_path, &p);
                        let hidden = rel.split('/').any(is_hidden);
                        if !hidden && !pending.contains(&rel) {
                            pending.push(rel);
                        }
                    }
                }
                Ok(Err(_)) => {}
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                    if !pending.is_empty() {
                        let _ = app.emit("vault-changed", std::mem::take(&mut pending));
                    }
                }
                // The watcher was replaced or dropped: stop this thread.
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// External tools: the official Obsidian CLI and Obsidian Headless (`ob`).

/// GUI apps on macOS start with a minimal PATH, so also ask the login shell.
fn login_shell_path() -> Option<String> {
    #[cfg(all(unix, desktop))]
    {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
        let out = Command::new(shell)
            .args(["-l", "-c", "printf %s \"$PATH\""])
            .stdin(Stdio::null())
            .output()
            .ok()?;
        let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if s.is_empty() { None } else { Some(s) }
    }
    #[cfg(not(all(unix, desktop)))]
    {
        None
    }
}

#[cfg(mobile)]
fn find_tool(_name: &str) -> Option<PathBuf> {
    None
}

#[cfg(desktop)]
fn find_tool(name: &str) -> Option<PathBuf> {
    if let Ok(p) = which::which(name) {
        return Some(p);
    }
    let mut dirs: Vec<PathBuf> = vec![
        "/usr/local/bin".into(),
        "/opt/homebrew/bin".into(),
        "/Applications/Obsidian.app/Contents/MacOS".into(),
    ];
    if let Some(home) = dirs::home_dir() {
        dirs.push(home.join(".local/bin"));
        dirs.push(home.join(".npm-global/bin"));
    }
    if let Some(path) = login_shell_path() {
        dirs.extend(std::env::split_paths(&path));
    }
    for d in dirs {
        let candidate = d.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct ToolStatus {
    obsidian_cli: Option<String>,
    headless: Option<String>,
}

#[derive(Default)]
struct Tools(Mutex<Option<(Option<PathBuf>, Option<PathBuf>)>>);

fn tools(state: &Tools) -> (Option<PathBuf>, Option<PathBuf>) {
    let mut guard = state.0.lock().unwrap();
    if guard.is_none() {
        *guard = Some((find_tool("obsidian"), find_tool("ob")));
    }
    guard.clone().unwrap()
}

#[tauri::command]
async fn tool_status(state: State<'_, Tools>, refresh: bool) -> CmdResult<ToolStatus> {
    if refresh {
        *state.0.lock().unwrap() = None;
    }
    let (cli, ob) = tools(&state);
    Ok(ToolStatus {
        obsidian_cli: cli.map(|p| p.to_string_lossy().into_owned()),
        headless: ob.map(|p| p.to_string_lossy().into_owned()),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RunOutput {
    stdout: String,
    stderr: String,
    code: Option<i32>,
    timed_out: bool,
}

fn run_with_timeout(bin: &Path, args: &[String], cwd: Option<&str>, timeout: Duration) -> CmdResult<RunOutput> {
    let mut cmd = Command::new(bin);
    cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    if let Some(path) = login_shell_path() {
        cmd.env("PATH", path);
    }
    let mut child = cmd.spawn().map_err(err)?;
    let started = Instant::now();
    let mut timed_out = false;
    let status = loop {
        if let Some(status) = child.try_wait().map_err(err)? {
            break Some(status);
        }
        if started.elapsed() > timeout {
            let _ = child.kill();
            timed_out = true;
            break None;
        }
        std::thread::sleep(Duration::from_millis(40));
    };
    let mut stdout = String::new();
    let mut stderr = String::new();
    if let Some(mut o) = child.stdout.take() {
        let _ = o.read_to_string(&mut stdout);
    }
    if let Some(mut e) = child.stderr.take() {
        let _ = e.read_to_string(&mut stderr);
    }
    Ok(RunOutput { stdout, stderr, code: status.and_then(|s| s.code()), timed_out })
}

/// Runs `obsidian <args>`. The desktop app must be running for the CLI to answer.
#[tauri::command]
async fn obsidian_cli(state: State<'_, Tools>, args: Vec<String>, cwd: Option<String>) -> CmdResult<RunOutput> {
    let (cli, _) = tools(&state);
    let bin = cli.ok_or("The Obsidian CLI is not installed.")?;
    tauri::async_runtime::spawn_blocking(move || run_with_timeout(&bin, &args, cwd.as_deref(), Duration::from_secs(8)))
        .await
        .map_err(err)?
}

/// Runs `ob <args>` (Obsidian Headless) for Sync.
#[tauri::command]
async fn headless_cli(state: State<'_, Tools>, args: Vec<String>) -> CmdResult<RunOutput> {
    let (_, ob) = tools(&state);
    let bin = ob.ok_or("Obsidian Headless (ob) is not installed.")?;
    tauri::async_runtime::spawn_blocking(move || run_with_timeout(&bin, &args, None, Duration::from_secs(180)))
        .await
        .map_err(err)?
}

/// Opens an obsidian:// URL (or a web link) with the system handler.
/// On iOS this switches to the Obsidian app.
#[tauri::command]
fn open_url(app: tauri::AppHandle, url: String) -> CmdResult<()> {
    if !(url.starts_with("obsidian://") || url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Unsupported link".into());
    }
    use tauri_plugin_opener::OpenerExt;
    app.opener().open_url(url, None::<&str>).map_err(err)
}

// ---------------------------------------------------------------------------
// Custom skins: <config>/Inkwell/skins/<name>/{skin.json, skin.css}

fn skins_root() -> Option<PathBuf> {
    dirs::config_dir().map(|d| d.join("Inkwell").join("skins"))
}

#[tauri::command]
fn skins_dir() -> CmdResult<String> {
    let dir = skins_root().ok_or("No config directory")?;
    fs::create_dir_all(&dir).map_err(err)?;
    Ok(dir.to_string_lossy().into_owned())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CustomSkin {
    id: String,
    manifest: String,
    css: String,
}

#[tauri::command]
fn list_custom_skins() -> Vec<CustomSkin> {
    let Some(dir) = skins_root() else { return vec![] };
    let Ok(entries) = fs::read_dir(dir) else { return vec![] };
    let mut out = Vec::new();
    for e in entries.flatten() {
        let p = e.path();
        if !p.is_dir() {
            continue;
        }
        let Ok(manifest) = fs::read_to_string(p.join("skin.json")) else { continue };
        let css = fs::read_to_string(p.join("skin.css")).unwrap_or_default();
        out.push(CustomSkin { id: e.file_name().to_string_lossy().into_owned(), manifest, css });
    }
    out
}

/// Reveals a folder in Finder / Explorer / the file manager.
#[tauri::command]
fn reveal(app: tauri::AppHandle, path: String) -> CmdResult<()> {
    use tauri_plugin_opener::OpenerExt;
    app.opener().open_path(path, None::<&str>).map_err(err)
}

#[tauri::command]
fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

// ---------------------------------------------------------------------------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // The menu bar only exists on desktop.
    #[cfg(desktop)]
    let builder = builder
        .menu(|app| menu::build(app))
        .on_menu_event(|app, e| menu::handle(app, e.id().as_ref()));
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_folder_access::init())
        .manage(WatchState::default())

        .manage(Tools::default())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            if let Some(window) = tauri::Manager::get_webview_window(app, "main") {
                use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};
                // The sidebar shows the desktop through this material, like Finder.
                let _ = apply_vibrancy(&window, NSVisualEffectMaterial::Sidebar, None, None);
            }
            #[cfg(desktop)]
            capture::setup(app)?;
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            known_vaults,
            open_vault,
            create_vault,
            list_files,
            read_notes,
            read_text,
            write_text,
            create_folder,
            rename_path,
            trash_path,
            copy_into,
            write_binary,
            save_export,
            read_config,
            write_config,
            #[cfg(desktop)]
            capture::capture_saved,
            #[cfg(desktop)]
            capture::print_page,
            watch_vault,
            tool_status,
            obsidian_cli,
            headless_cli,
            open_url,
            skins_dir,
            list_custom_skins,
            reveal,
            now_ms
        ])
        .run(tauri::generate_context!())
        .expect("error while running Inkwell");
}

#[cfg(all(test, desktop, target_os = "linux"))]
mod tests {
    use super::*;

    #[test]
    fn registers_a_new_vault_with_obsidian_and_keeps_existing_ones() {
        let tmp = std::env::temp_dir().join(format!("inkwell-test-{}", now_ms()));
        let cfg = tmp.join("config");
        fs::create_dir_all(cfg.join("obsidian")).unwrap();
        fs::write(
            cfg.join("obsidian/obsidian.json"),
            r#"{"vaults":{"abc":{"path":"/old/vault","ts":1,"open":true}},"frame":"native"}"#,
        )
        .unwrap();
        std::env::set_var("XDG_CONFIG_HOME", &cfg);
        let vault = tmp.join("New Vault");
        fs::create_dir_all(&vault).unwrap();
        register_with_obsidian(&vault).unwrap();
        register_with_obsidian(&vault).unwrap(); // idempotent
        let json: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(cfg.join("obsidian/obsidian.json")).unwrap()).unwrap();
        let vaults = json["vaults"].as_object().unwrap();
        assert_eq!(vaults.len(), 2);
        assert_eq!(json["frame"], "native");
        assert!(vaults.values().any(|v| v["path"] == vault.to_string_lossy().as_ref()));
        assert_eq!(vaults["abc"]["open"], true);

        // Opening a plain folder turns it into a vault and lists it in Obsidian.
        let plain = tmp.join("Plain notes");
        fs::create_dir_all(&plain).unwrap();
        make_obsidian_vault(&plain);
        assert!(plain.join(".obsidian/app.json").is_file());
        // An existing vault keeps its own settings untouched.
        let existing = tmp.join("Existing");
        fs::create_dir_all(existing.join(".obsidian")).unwrap();
        fs::write(existing.join(".obsidian/app.json"), r#"{"vimMode":true}"#).unwrap();
        make_obsidian_vault(&existing);
        assert_eq!(fs::read_to_string(existing.join(".obsidian/app.json")).unwrap(), r#"{"vimMode":true}"#);
        let json: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(cfg.join("obsidian/obsidian.json")).unwrap()).unwrap();
        let listed: Vec<String> = json["vaults"].as_object().unwrap().values().map(|v| v["path"].as_str().unwrap().to_string()).collect();
        assert!(listed.contains(&plain.to_string_lossy().into_owned()));
        assert!(listed.contains(&existing.to_string_lossy().into_owned()));
        assert_eq!(listed.len(), 4);
        let _ = fs::remove_dir_all(tmp);
    }
}
