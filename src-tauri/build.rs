fn main() {
    // El JSON de Drive se embebe con option_env!("VC_DRIVE_SA_JSON"), que se
    // evalúa en tiempo de compilación. Sin esta línea, cargo NO recompila
    // cuando cambia la variable (no lo ve como "cambio de código") y el JSON
    // embebido queda viejo/vacío. Esto fuerza el recompilado al cambiar.
    println!("cargo:rerun-if-env-changed=VC_DRIVE_SA_JSON");
    tauri_build::build()
}
