const COMMANDS: &[&str] = &["pick", "restore", "forget"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).ios_path("ios").build();
}
