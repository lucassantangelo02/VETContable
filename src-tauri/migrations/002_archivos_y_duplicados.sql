-- =================================================================
-- SCHEMA v2 · Detección de archivos duplicados
-- 10/05/2026
-- =================================================================

-- Lleva registro de qué archivos de Drive ya fueron procesados.
-- La idea es: si el mismo archivo (mismo file_id de Drive O mismo nombre+tamaño+md5)
-- aparece de nuevo en una sync posterior, lo detectamos y NO lo reprocesamos.
-- Si el mismo cliente aparece en archivos distintos del mismo tipo (ej: mismo
-- resumen subido dos veces con nombres distintos), también lo detectamos.

CREATE TABLE archivos_procesados (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    drive_file_id   TEXT NOT NULL UNIQUE,           -- id único de Drive
    nombre          TEXT NOT NULL,
    tipo            TEXT NOT NULL,                  -- 'resumen' | 'cobranza'
    tamano          INTEGER,                        -- bytes (de Drive metadata)
    fecha_archivo   TEXT,                           -- modifiedTime de Drive
    contenido_hash  TEXT,                           -- md5 del contenido (detecta mismo contenido con otro nombre)
    procesado_at    INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX idx_archivos_hash ON archivos_procesados(contenido_hash);
CREATE INDEX idx_archivos_tipo ON archivos_procesados(tipo);

-- Duplicados detectados: mismo cliente aparece en > 1 resumen o pago.
-- Se reescribe entero en cada sync (DELETE + INSERT).
CREATE TABLE duplicados (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo            TEXT NOT NULL,                  -- 'resumen' | 'pago' | 'archivo'
    nombre_norm     TEXT,                           -- veterinario normalizado (cuando aplica)
    descripcion     TEXT NOT NULL,                  -- "MARIO CASTEX aparece en 2 archivos"
    detalles        TEXT,                           -- JSON con los archivos/montos involucrados
    detectado_at    INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX idx_duplicados_tipo ON duplicados(tipo);
