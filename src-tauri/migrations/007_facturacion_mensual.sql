-- =================================================================
-- SCHEMA v7 · Facturación mensual (para cruzar con cantidad de análisis)
-- =================================================================
--
-- En cada sync, el parser de resúmenes suma los movimientos (FC + DI + ND − NC)
-- por la FECHA REAL de cada movimiento y por veterinario. Así se obtiene la
-- facturación de cada mes (no el saldo acumulado / deuda). Como los resúmenes
-- se reemplazan cada mes en Drive, esta tabla va guardando la historia: cada
-- mes que se sube queda registrado y no se pisa con los meses anteriores.
--
-- Cruzando esto con la cantidad de análisis (SistemaVET) se calcula el
-- $ por análisis → para distinguir crecimiento real de inflación.

CREATE TABLE facturacion_mensual (
    veterinario_id  INTEGER NOT NULL REFERENCES veterinarios(id) ON DELETE CASCADE,
    anio            INTEGER NOT NULL,
    mes             INTEGER NOT NULL,          -- 1..12
    facturado       REAL NOT NULL DEFAULT 0,   -- FC + DI + ND − NC del mes
    updated_at      INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    PRIMARY KEY (veterinario_id, anio, mes)
);
CREATE INDEX idx_facturacion_ym ON facturacion_mensual(anio, mes);
