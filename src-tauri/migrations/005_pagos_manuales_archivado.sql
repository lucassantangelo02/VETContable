-- =================================================================
-- SCHEMA v5 · Archivado de pagos manuales (corte mensual)
-- =================================================================
--
-- Problema: un pago manual vivía para siempre en `pagos_manuales` y se volvía
-- a sumar en cada sync. Cuando llegaba el mes siguiente (se reemplazan los
-- archivos de Drive), ese pago del mes anterior seguía apareciendo en el mes
-- nuevo.
--
-- Solución: cuando el usuario guarda el snapshot mensual (cierra el mes), los
-- pagos manuales activos pasan a `archivado = 1`. A partir de ahí ya NO se
-- re-aplican al resumen (pero quedan guardados como registro, y ya fueron
-- capturados en el snapshot de ese mes). Sólo los pagos con `archivado = 0`
-- cuentan para el mes en curso.

ALTER TABLE pagos_manuales ADD COLUMN archivado INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_pagos_manuales_archivado ON pagos_manuales(archivado);
