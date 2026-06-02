// Esto previene que se abra una consola en Windows en builds de release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    vetcobranzas_lib::run()
}
