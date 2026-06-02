-- =================================================================
-- SCHEMA INICIAL · VetCobranzas
-- Versión 1 · 09/05/2026
--
-- Notas de diseño:
--   * Los nombres de veterinarios y viajantes son TEXT NOT NULL.
--   * Los montos son REAL (SQLite no tiene DECIMAL nativo, REAL es suficiente
--     para el orden de magnitud que manejamos).
--   * Toda fila lleva created_at / updated_at en UNIX epoch (ms).
--   * Foreign keys ON: ver pragma al final.
-- =================================================================

-- Configuración de la app (clave/valor)
-- Reemplaza al localStorage 'vetcobranzas-config'.
CREATE TABLE config (
    key         TEXT PRIMARY KEY NOT NULL,
    value       TEXT NOT NULL,         -- siempre serializado como JSON
    updated_at  INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

-- Catálogo de viajantes (ej: Guido, Mario, Ricardo, Las Flores, Facundo, Derivantes)
CREATE TABLE viajantes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre      TEXT NOT NULL UNIQUE,
    activo      INTEGER NOT NULL DEFAULT 1,    -- 0/1
    created_at  INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

-- Maestro de veterinarios (lo que en AppSheet era Datos_Excel)
CREATE TABLE veterinarios (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre          TEXT NOT NULL,
    nombre_norm     TEXT NOT NULL,        -- normalizado: UPPER + sin acentos + sort palabras
    viajante_id     INTEGER REFERENCES viajantes(id) ON DELETE SET NULL,
    saldo_inicial   REAL NOT NULL DEFAULT 0,
    moroso          INTEGER NOT NULL DEFAULT 0,    -- 0/1, reemplaza ESTADO=INACTIVO
    notas           TEXT,
    created_at      INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    updated_at      INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    UNIQUE(nombre_norm)
);
CREATE INDEX idx_vets_nombre_norm  ON veterinarios(nombre_norm);
CREATE INDEX idx_vets_viajante     ON veterinarios(viajante_id);
CREATE INDEX idx_vets_moroso       ON veterinarios(moroso);

-- Resumen consolidado por veterinario (lo que en AppSheet era Resumen).
-- Se reescribe entero en cada sync. Pensado para reads rápidos del frontend.
-- (No hace falta histórico fila-a-fila porque snapshots cumple esa función.)
CREATE TABLE resumen (
    veterinario_id  INTEGER PRIMARY KEY REFERENCES veterinarios(id) ON DELETE CASCADE,
    deuda_total     REAL NOT NULL DEFAULT 0,
    facturado       REAL NOT NULL DEFAULT 0,
    sin_factura     REAL NOT NULL DEFAULT 0,
    pagado          REAL NOT NULL DEFAULT 0,
    diferencia      REAL NOT NULL DEFAULT 0,
    aging_al_dia    REAL NOT NULL DEFAULT 0,
    aging_m3        REAL NOT NULL DEFAULT 0,
    aging_m6        REAL NOT NULL DEFAULT 0,
    aging_m9        REAL NOT NULL DEFAULT 0,
    last_sync_at    INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

-- Pagos detectados pero sin viajante asignado (DESCONOCIDOS)
-- Aparecen acá hasta que se carguen al maestro.
CREATE TABLE desconocidos (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre          TEXT NOT NULL,
    nombre_norm     TEXT NOT NULL,
    pagado          REAL NOT NULL DEFAULT 0,
    deuda           REAL NOT NULL DEFAULT 0,
    detectado_en    TEXT NOT NULL,        -- 'cobranzas' | 'comprobantes' | 'ambos'
    last_seen_at    INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    UNIQUE(nombre_norm)
);

-- Snapshots mensuales para el módulo de Historial.
-- Reemplaza al localStorage 'vetcobranzas-historial'.
CREATE TABLE snapshots (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    year            INTEGER NOT NULL,
    month           INTEGER NOT NULL,         -- 1..12
    deuda_total     REAL NOT NULL,
    total_pagado    REAL NOT NULL,
    saldo_pendiente REAL NOT NULL,
    efectividad     REAL NOT NULL,            -- 0..1
    nota            TEXT,
    saved_at        INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    UNIQUE(year, month)
);
CREATE INDEX idx_snap_year ON snapshots(year);

-- Logs del sistema (lo que en AppSheet era _Logs)
CREATE TABLE logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha       INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    funcion     TEXT,
    mensaje     TEXT NOT NULL,
    nivel       TEXT NOT NULL DEFAULT 'info'   -- 'info' | 'warn' | 'error'
);
CREATE INDEX idx_logs_fecha ON logs(fecha DESC);
CREATE INDEX idx_logs_nivel ON logs(nivel);

-- Faltantes (vets en el maestro pero sin resumen subido en la última sync).
-- Se reescribe entero cada sync, igual que resumen.
CREATE TABLE faltantes (
    veterinario_id  INTEGER PRIMARY KEY REFERENCES veterinarios(id) ON DELETE CASCADE,
    last_sync_at    INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
