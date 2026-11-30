const COMMANDS: &[&str] = &["pick", "restore", "forget", "remember"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).ios_path("ios").build();
}
