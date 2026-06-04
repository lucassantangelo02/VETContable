-- =================================================================
-- SCHEMA v6 · Discrepancias de resumen
-- =================================================================
--
-- Cuando el parser de resúmenes calcula el total de un cliente y NO coincide
-- con el "TOTAL GENERAL CLIENTE" que trae el archivo, eso es una discrepancia
-- (algo no cuadra en ese resumen). Antes sólo se logueaba; ahora la guardamos
-- para mostrarla como tarjeta en Faltantes. Se reescribe entera en cada sync.

CREATE TABLE discrepancias (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    veterinario     TEXT NOT NULL,
    nombre_norm     TEXT,
    calculado       REAL NOT NULL,         -- lo que calculó el programa
    archivo         REAL NOT NULL,         -- el total que dice el archivo
    diferencia      REAL NOT NULL,         -- |calculado - archivo|
    archivo_nombre  TEXT,                  -- en qué archivo se detectó
    detectado_at    INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX idx_discrepancias_norm ON discrepancias(nombre_norm);
