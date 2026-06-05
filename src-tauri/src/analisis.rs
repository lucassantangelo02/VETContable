// Integración con SistemaVET (VETAnalisis).
//
// SistemaVET es la app de análisis (Python) del laboratorio. Guarda toda su
// data en un SQLite: `%LOCALAPPDATA%\Programs\SistemaVET\outputs\base_procesada.db`,
// tabla `base` con: FECHA, VETERINARIO, LOCALIDAD, VIAJANTE, CANTIDAD, etc.
//
// Como ambos programas viven en la misma PC, VETContable lee esa base para
// medir el VOLUMEN de análisis (cantidad real, a prueba de inflación) por
// localidad/veterinario/viajante, con la historia completa.
//
// Para no tocar ni trabar la base de SistemaVET, NO la abrimos en su lugar:
// la COPIAMOS al directorio de datos de VETContable y leemos la copia (con el
// plugin de SQL, como una segunda base). La copia se refresca en cada sync.

use serde::Serialize;
use tauri::Manager;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalisisCacheInfo {
    /// true si se encontró la base de SistemaVET y se copió.
    pub found: bool,
    /// ruta de origen que se intentó (para diagnóstico en la UI).
    pub src_path: String,
}

/// Copia la base de SistemaVET al directorio de VETContable como `va_analisis.db`.
/// Si `src_path` viene vacío, usa la ruta por defecto de instalación.
#[tauri::command]
pub fn cache_analisis_db(
    app: tauri::AppHandle,
    src_path: Option<String>,
) -> Result<AnalisisCacheInfo, String> {
    let src = match src_path {
        Some(p) if !p.trim().is_empty() => std::path::PathBuf::from(p),
        _ => {
            let local = std::env::var("LOCALAPPDATA")
                .map_err(|_| "No se encontró LOCALAPPDATA".to_string())?;
            std::path::PathBuf::from(local)
                .join("Programs")
                .join("SistemaVET")
                .join("outputs")
                .join("base_procesada.db")
        }
    };

    let src_str = src.to_string_lossy().into_owned();

    if !src.exists() {
        // No está SistemaVET en esta PC: no es un error, simplemente no hay datos.
        return Ok(AnalisisCacheInfo { found: false, src_path: src_str });
    }

    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("No se pudo resolver el directorio de datos: {}", e))?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let dest = dir.join("va_analisis.db");
    std::fs::copy(&src, &dest)
        .map_err(|e| format!("No se pudo copiar la base de SistemaVET: {}", e))?;

    Ok(AnalisisCacheInfo { found: true, src_path: src_str })
}
