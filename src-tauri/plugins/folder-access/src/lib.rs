#![cfg_attr(not(target_os = "ios"), allow(dead_code, unused_imports))]
//! Folder access for iOS.
//!
//! iOS apps are sandboxed: Inkwell can only read an Obsidian vault in iCloud
//! Drive (or another app's folder) after the user picks it in the system
//! folder picker. The Swift side keeps a security-scoped bookmark so access
//! survives relaunches. On other platforms these commands are no-ops; desktop
//! builds use the normal folder dialog and plain file paths.


use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, TauriPlugin},
    Manager, Runtime,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Folder {
    pub path: String,
    pub name: String,
}

#[derive(Debug, Deserialize)]
struct PickResponse {
    folder: Option<Folder>,
}

#[derive(Debug, Deserialize)]
struct RestoreResponse {
    folders: Vec<Folder>,
}

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_folder_access);

#[cfg(target_os = "ios")]
struct Handle<R: Runtime>(tauri::plugin::PluginHandle<R>);

#[tauri::command]
async fn pick<R: Runtime>(app: tauri::AppHandle<R>) -> Result<Option<Folder>, String> {
    #[cfg(target_os = "ios")]
    {
        let handle = app.state::<Handle<R>>().0.clone();
        return tauri::async_runtime::spawn_blocking(move || {
            handle
                .run_mobile_plugin::<PickResponse>("pick", ())
                .map(|r| r.folder)
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = app;
        let _: Option<PickResponse> = None;
        Ok(None)
    }
}

/// Re-opens every folder picked before. Call once at launch.
#[tauri::command]
async fn restore<R: Runtime>(app: tauri::AppHandle<R>) -> Result<Vec<Folder>, String> {
    #[cfg(target_os = "ios")]
    {
        let handle = app.state::<Handle<R>>().0.clone();
        return tauri::async_runtime::spawn_blocking(move || {
            handle
                .run_mobile_plugin::<RestoreResponse>("restore", ())
                .map(|r| r.folders)
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = app;
        let _: Option<RestoreResponse> = None;
        Ok(vec![])
    }
}

#[derive(Serialize)]
struct ForgetArgs {
    path: String,
}

#[tauri::command]
async fn forget<R: Runtime>(app: tauri::AppHandle<R>, path: String) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    {
        let handle = app.state::<Handle<R>>().0.clone();
        return tauri::async_runtime::spawn_blocking(move || {
            handle
                .run_mobile_plugin::<serde_json::Value>("forget", ForgetArgs { path })
                .map(|_| ())
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (app, ForgetArgs { path });
        Ok(())
    }
}

/// Keep access to a folder created inside an already-picked folder
/// (a new vault made in iCloud Drive > Obsidian), across launches.
#[tauri::command]
async fn remember<R: Runtime>(app: tauri::AppHandle<R>, path: String) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    {
        let handle = app.state::<Handle<R>>().0.clone();
        return tauri::async_runtime::spawn_blocking(move || {
            handle
                .run_mobile_plugin::<serde_json::Value>("remember", ForgetArgs { path })
                .map(|_| ())
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (app, ForgetArgs { path });
        Ok(())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("folder-access")
        .invoke_handler(tauri::generate_handler![pick, restore, forget, remember])
        .setup(|app, api| {
            #[cfg(target_os = "ios")]
            {
                let handle = api.register_ios_plugin(init_plugin_folder_access)?;
                app.manage(Handle(handle));
            }
            #[cfg(not(target_os = "ios"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}
