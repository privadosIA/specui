// Evita la ventana de consola extra en Windows en release; en macOS no hace nada.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    specui_desktop_lib::run()
}
