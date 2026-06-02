-- =================================================================
-- SCHEMA v3 · Localidad de veterinarios + pagos manuales
-- =================================================================

-- 1. Localidad del veterinario.
--    Se agrega vacía (NULL) para todos los existentes; se completa a mano
--    desde la sección Datos → Veterinarios. Sirve para el análisis por
--    localidad del dashboard (deuda vs cobrado por zona).
ALTER TABLE veterinarios ADD COLUMN localidad TEXT;
CREATE INDEX IF NOT EXISTS idx_vets_localidad ON veterinarios(localidad);

-- 2. Pagos cargados manualmente desde la app (no vienen de un archivo de Drive).
--    Cada sync resetea `resumen.pagado` y lo recalcula desde los archivos de
--    cobranzas; para que estos pagos no se pierdan, se guardan acá y se
--    vuelven a sumar al `pagado` del resumen en cada sincronización.
CREATE TABLE pagos_manuales (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    veterinario_id  INTEGER NOT NULL REFERENCES veterinarios(id) ON DELETE CASCADE,
    monto           REAL NOT NULL DEFAULT 0,
    nota            TEXT,
    created_at      INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX idx_pagos_manuales_vet ON pagos_manuales(veterinario_id);
