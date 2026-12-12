// Akechi desktop (Windows, macOS). Everything is in lib.rs.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    akechi_lib::run()
}
