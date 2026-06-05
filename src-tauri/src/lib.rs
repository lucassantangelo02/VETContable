use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

mod drive;
mod analisis;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "schema_inicial",
            kind: MigrationKind::Up,
            sql: include_str!("../migrations/001_schema_inicial.sql"),
        },
        Migration {
            version: 2,
            description: "archivos_y_duplicados",
            kind: MigrationKind::Up,
            sql: include_str!("../migrations/002_archivos_y_duplicados.sql"),
        },
        Migration {
            version: 3,
            description: "localidad_y_pagos_manuales",
            kind: MigrationKind::Up,
            sql: include_str!("../migrations/003_localidad_y_pagos_manuales.sql"),
        },
        Migration {
            version: 4,
            description: "snapshots_localidad",
            kind: MigrationKind::Up,
            sql: include_str!("../migrations/004_snapshots_localidad.sql"),
        },
        Migration {
            version: 5,
            description: "pagos_manuales_archivado",
            kind: MigrationKind::Up,
            sql: include_str!("../migrations/005_pagos_manuales_archivado.sql"),
        },
        Migration {
            version: 6,
            description: "discrepancias",
            kind: MigrationKind::Up,
            sql: include_str!("../migrations/006_discrepancias.sql"),
        },
        Migration {
            version: 7,
            description: "facturacion_mensual",
            kind: MigrationKind::Up,
            sql: include_str!("../migrations/007_facturacion_mensual.sql"),
        },
    ];

    tauri::Builder::default()
        // Single-instance: si el usuario hace doble-clic rápido y arranca el .exe
        // dos veces, la segunda instancia llega acá. En vez de abrir otra ventana
        // (lo que dejaba un proceso zombie con la UI en blanco), traemos al frente
        // la ventana ya existente y la segunda instancia se cierra sola.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                // Si estaba minimizada, restaurarla; después, foco al frente.
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_shell::init())
        // Updater + process: chequean GitHub releases y permiten relanzar tras
        // actualizar. Sólo tienen sentido en desktop.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:vetcobranzas.db", migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            drive::drive_validate_credentials,
            drive::drive_test_connection,
            drive::drive_list_folder,
            drive::drive_download_file,
            drive::drive_embedded_credentials,
            analisis::cache_analisis_db,
        ])
        .run(tauri::generate_context!())
        .expect("error al inicializar la aplicación de Tauri");
}
