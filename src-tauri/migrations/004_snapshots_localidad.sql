-- =================================================================
-- SCHEMA v4 · Snapshots mensuales por localidad
-- =================================================================
--
-- Para responder "¿conviene seguir mandando análisis a esta localidad?" no
-- alcanza con la foto actual: hay que ver la TENDENCIA del volumen facturado
-- mes a mes. Si en una localidad el volumen baja sostenidamente, puede ser que
-- haya entrado un competidor y estemos perdiendo mercado ahí.
--
-- Esta tabla guarda, por cada mes capturado (junto con el snapshot global del
-- Historial), el total por localidad. Así el dashboard puede graficar la
-- evolución.

CREATE TABLE snapshots_localidad (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    year            INTEGER NOT NULL,
    month           INTEGER NOT NULL,          -- 1..12
    localidad       TEXT NOT NULL,
    facturado       REAL NOT NULL DEFAULT 0,   -- neto facturado del período
    deuda_total     REAL NOT NULL DEFAULT 0,   -- total general (proxy de volumen/producción)
    pagado          REAL NOT NULL DEFAULT 0,
    vets            INTEGER NOT NULL DEFAULT 0, -- cuántos vets aportaron
    saved_at        INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    UNIQUE(year, month, localidad)
);
CREATE INDEX idx_snaploc_ym ON snapshots_localidad(year, month);
CREATE INDEX idx_snaploc_loc ON snapshots_localidad(localidad);
