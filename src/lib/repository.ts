/**
 * Repository: queries reutilizables sobre la base de datos.
 * Las páginas y los stores llaman a estas funciones; nadie más escribe SQL.
 */

import { getDb } from './db';
import { normalizarNombre } from './normalizar';

/* ───── Tipos ───── */

export interface VetRow {
  id: number;
  nombre: string;
  viajante: string | null;
  viajante_id: number | null;
  localidad: string | null;
  saldo_inicial: number;
  moroso: number;
  // datos del resumen (LEFT JOIN, pueden ser null si no hay resumen)
  deuda_total: number | null;
  facturado: number | null;
  sin_factura: number | null;
  pagado: number | null;
  diferencia: number | null;
  aging_al_dia: number | null;
  aging_m3: number | null;
  aging_m6: number | null;
  aging_m9: number | null;
}

export interface ViajanteRow {
  id: number;
  nombre: string;
  activo: number;
}

export interface SnapshotRow {
  id: number;
  year: number;
  month: number;
  deuda_total: number;
  total_pagado: number;
  saldo_pendiente: number;
  efectividad: number;
  nota: string | null;
  saved_at: number;
}

export interface LogRow {
  id: number;
  fecha: number;
  funcion: string | null;
  mensaje: string;
  nivel: 'info' | 'warn' | 'error';
}

export interface DesconocidoRow {
  id: number;
  nombre: string;
  pagado: number;
  deuda: number;
  detectado_en: 'cobranzas' | 'comprobantes' | 'ambos';
}

export interface KpiSummary {
  deudaTotal: number;
  /** Total cobrado: imputado + sin asignar. Es lo que entró por la puerta. */
  totalCobrado: number;
  /** Cobrado imputado a algún viajante. */
  cobradoImputado: number;
  /** Cobrado de veterinarios que aún no están en el maestro (DESCONOCIDOS). */
  cobradoSinAsignar: number;
  saldoPendiente: number;
  efectividad: number;
}

/* ───── Veterinarios ───── */

export async function getAllVeterinarios(): Promise<VetRow[]> {
  return getDb().select<VetRow>(`
    SELECT v.id, v.nombre, v.viajante_id, v.localidad, v.saldo_inicial, v.moroso,
           j.nombre AS viajante,
           r.deuda_total, r.facturado, r.sin_factura, r.pagado, r.diferencia,
           r.aging_al_dia, r.aging_m3, r.aging_m6, r.aging_m9
    FROM veterinarios v
    LEFT JOIN viajantes j ON v.viajante_id = j.id
    LEFT JOIN resumen   r ON v.id = r.veterinario_id
    ORDER BY v.nombre
  `);
}

export async function addVeterinario(data: {
  nombre: string;
  viajanteId: number | null;
  saldoInicial: number;
  localidad?: string | null;
}): Promise<{ ok: boolean; error?: string; id?: number }> {
  const norm = normalizarNombre(data.nombre);
  if (!norm) return { ok: false, error: 'Nombre vacío.' };

  // Chequeo de duplicado
  const existing = await getDb().select<{ id: number }>(
    "SELECT id FROM veterinarios WHERE nombre_norm = ?",
    [norm]
  );
  if (existing.length > 0) {
    return { ok: false, error: 'Ese veterinario ya existe en el maestro.' };
  }

  const localidad = data.localidad?.trim() ? data.localidad.trim().toUpperCase() : null;
  const result = await getDb().execute(
    `INSERT INTO veterinarios (nombre, nombre_norm, viajante_id, localidad, saldo_inicial, moroso, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.nombre.toUpperCase(), norm, data.viajanteId, localidad, data.saldoInicial, 0,
      Date.now(), Date.now(),
    ]
  );

  // Reconciliar la tabla `desconocidos`: si ya había pagos huérfanos cuyo
  // nombre normalizado coincide con este vet (exact o subset), pasarlos a
  // `resumen` ahora y borrarlos de desconocidos. Sin esto el vet recién
  // agregado seguiría apareciendo en "Sin viajante asignado" hasta el
  // próximo sync completo con Drive (que es exactamente lo que el usuario
  // reportó: "lo agrego, le doy actualizar y sigue ahí").
  const vetId = result.lastInsertId;
  if (vetId != null) {
    await reconcileDesconocidosForVet(vetId, norm);
  }

  await logEvent('addVeterinario', `Agregado: ${data.nombre.toUpperCase()}`, 'info');

  return { ok: true, id: vetId };
}

/**
 * Pasa a `resumen` todos los pagos huérfanos (filas de `desconocidos`) cuyo
 * nombre normalizado matchea contra el vet recién agregado/actualizado, y
 * los borra de desconocidos.
 *
 * Estrategia de matching, en orden:
 *   1. Exact match sobre nombre_norm.
 *   2. Subset match BIDIRECCIONAL por palabras: o bien las palabras del vet
 *      son subconjunto de las del desconocido, o al revés. Requiere que
 *      AMBOS lados tengan ≥2 palabras (evita falsos positivos como matchear
 *      "LOPEZ" contra "ANA LOPEZ"). Cubre los dos casos típicos:
 *        – El usuario carga "Moscoloni Emilio" en el maestro pero la
 *          cobranza viene como "MOSCOLONI EMILIO ADRIAN" (vet ⊆ desconocido).
 *        – El usuario carga el nombre completo "Moscoloni Emilio Adrian"
 *          pero la cobranza viene corta "MOSCOLONI EMILIO" (desconocido ⊆ vet).
 *      Antes solo cubríamos el primer caso y el segundo dejaba al vet
 *      apareciendo en faltantes para siempre — exactamente lo que reportó
 *      el usuario.
 */
async function reconcileDesconocidosForVet(vetId: number, vetNorm: string): Promise<void> {
  const vetWords = vetNorm.split(' ').filter(Boolean);
  if (vetWords.length === 0) return;
  const vetWordsSet = new Set(vetWords);

  const descs = await getDb().select<{ id: number; nombre_norm: string; pagado: number }>(
    "SELECT id, nombre_norm, pagado FROM desconocidos"
  );

  const matched = descs.filter((d) => {
    if (d.nombre_norm === vetNorm) return true;
    const dWords = d.nombre_norm.split(' ').filter(Boolean);
    // Ambos lados deben tener ≥2 palabras para que el subset-match sea seguro.
    // Con 1 palabra hay demasiados falsos positivos (apellidos compartidos).
    if (vetWords.length < 2 || dWords.length < 2) return false;
    const dWordsSet = new Set(dWords);
    const vetInD = vetWords.every((w) => dWordsSet.has(w));
    const dInVet = dWords.every((w) => vetWordsSet.has(w));
    return vetInD || dInVet;
  });
  if (matched.length === 0) return;

  const totalPagado = matched.reduce((s, d) => s + (d.pagado || 0), 0);

  // Sumar el pagado al resumen del vet. Si no hay row de resumen, la
  // creamos vacía pero con el pagado y la diferencia coherentes.
  await getDb().execute(
    `INSERT OR REPLACE INTO resumen
      (veterinario_id, deuda_total, facturado, sin_factura, pagado, diferencia,
       aging_al_dia, aging_m3, aging_m6, aging_m9, last_sync_at)
     VALUES (
       ?,
       COALESCE((SELECT deuda_total FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT facturado FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT sin_factura FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT pagado FROM resumen WHERE veterinario_id = ?), 0) + ?,
       COALESCE((SELECT deuda_total FROM resumen WHERE veterinario_id = ?), 0) -
         (COALESCE((SELECT pagado FROM resumen WHERE veterinario_id = ?), 0) + ?),
       COALESCE((SELECT aging_al_dia FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT aging_m3 FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT aging_m6 FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT aging_m9 FROM resumen WHERE veterinario_id = ?), 0),
       ?
     )`,
    [
      vetId, vetId, vetId, vetId,
      vetId, totalPagado,            // pagado = pagado + totalPagado
      vetId, vetId, totalPagado,     // diferencia = deuda - (pagado + totalPagado)
      vetId, vetId, vetId, vetId,
      Date.now(),
    ]
  );

  // Borrar las filas matcheadas
  const ids = matched.map((d) => d.id);
  // SQLite admite IN (?, ?, ?...) con parámetros, pero el plugin de tauri
  // no siempre permite arrays de tamaño variable; armamos los placeholders.
  const placeholders = ids.map(() => '?').join(',');
  await getDb().execute(
    `DELETE FROM desconocidos WHERE id IN (${placeholders})`,
    ids
  );
}

/**
 * Reconcilia *toda* la tabla `desconocidos` contra el maestro de veterinarios.
 *
 * Para cada desconocido busca el mejor vet del maestro (exact match o
 * bidirectional subset match con ≥2 palabras a cada lado, ganando el match
 * más específico). Si encuentra un match, suma el `pagado` al `resumen` del
 * vet y borra la fila de desconocidos.
 *
 * Se llama desde:
 *   – El early-exit de syncFromDrive: cuando no hay archivos nuevos en
 *     Drive, igual queremos darle una pasada a desconocidos para que vets
 *     agregados al maestro recientemente dejen de aparecer en faltantes.
 *     Sin esto, el usuario que cargó un vet con código viejo
 *     (unidireccional) lo seguiría viendo en faltantes para siempre.
 *
 * Devuelve cuántas filas se movieron, útil para logging.
 */
export async function reconcileAllDesconocidos(): Promise<{ moved: number }> {
  const db = getDb();

  const maestro = await db.select<{ id: number; nombre_norm: string }>(
    "SELECT id, nombre_norm FROM veterinarios"
  );
  if (maestro.length === 0) return { moved: 0 };

  const idsByNorm = new Map<string, number>();
  const vetsConPalabras = maestro.map((v) => ({
    id: v.id,
    norm: v.nombre_norm,
    words: new Set(v.nombre_norm.split(' ').filter(Boolean)),
  }));
  for (const v of maestro) idsByNorm.set(v.nombre_norm, v.id);

  const descs = await db.select<{ id: number; nombre_norm: string; pagado: number }>(
    "SELECT id, nombre_norm, pagado FROM desconocidos"
  );
  if (descs.length === 0) return { moved: 0 };

  // Agrupar movimientos por vet para no pegarle al SQL una vez por desconocido
  const pagoDeltaByVet = new Map<number, number>();
  const descIdsToDelete: number[] = [];

  for (const d of descs) {
    // Exact match
    let vetId: number | undefined = idsByNorm.get(d.nombre_norm);
    if (!vetId) {
      // Bidirectional subset match — misma lógica que sync.ts
      const dWords = new Set(d.nombre_norm.split(' ').filter(Boolean));
      let bestScore = 0;
      for (const vet of vetsConPalabras) {
        if (vet.words.size < 2 || dWords.size < 2) continue;
        let vetInD = true;
        for (const w of vet.words) { if (!dWords.has(w)) { vetInD = false; break; } }
        let dInVet = true;
        for (const w of dWords) { if (!vet.words.has(w)) { dInVet = false; break; } }
        if (!vetInD && !dInVet) continue;
        const score = Math.min(vet.words.size, dWords.size);
        if (score > bestScore) {
          bestScore = score;
          vetId = vet.id;
        }
      }
    }
    if (vetId) {
      pagoDeltaByVet.set(vetId, (pagoDeltaByVet.get(vetId) ?? 0) + (d.pagado || 0));
      descIdsToDelete.push(d.id);
    }
  }

  if (descIdsToDelete.length === 0) return { moved: 0 };

  // Aplicar los deltas de `pagado` al resumen de cada vet matcheado
  for (const [vetId, delta] of pagoDeltaByVet.entries()) {
    await db.execute(
      `INSERT OR REPLACE INTO resumen
        (veterinario_id, deuda_total, facturado, sin_factura, pagado, diferencia,
         aging_al_dia, aging_m3, aging_m6, aging_m9, last_sync_at)
       VALUES (
         ?,
         COALESCE((SELECT deuda_total FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT facturado FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT sin_factura FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT pagado FROM resumen WHERE veterinario_id = ?), 0) + ?,
         COALESCE((SELECT deuda_total FROM resumen WHERE veterinario_id = ?), 0) -
           (COALESCE((SELECT pagado FROM resumen WHERE veterinario_id = ?), 0) + ?),
         COALESCE((SELECT aging_al_dia FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT aging_m3 FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT aging_m6 FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT aging_m9 FROM resumen WHERE veterinario_id = ?), 0),
         ?
       )`,
      [
        vetId, vetId, vetId, vetId,
        vetId, delta,
        vetId, vetId, delta,
        vetId, vetId, vetId, vetId,
        Date.now(),
      ]
    );
  }

  // Borrar todas las filas matcheadas de una
  const placeholders = descIdsToDelete.map(() => '?').join(',');
  await db.execute(
    `DELETE FROM desconocidos WHERE id IN (${placeholders})`,
    descIdsToDelete
  );

  return { moved: descIdsToDelete.length };
}

/**
 * Borra un veterinario del maestro. Las tablas `resumen` y `faltantes`
 * limpian sus filas asociadas automáticamente vía ON DELETE CASCADE; la
 * tabla `desconocidos` queda intacta a propósito (no está vinculada por
 * FK — son nombres detectados de archivos, no del maestro).
 *
 * Si el vet tenía pagos cargados, esos pagos se PIERDEN del cálculo (porque
 * dejan de tener vet al cual estar asociados). En la próxima sync con
 * archivos nuevos, los pagos vuelven a aparecer y, si el nombre no matchea
 * a ningún vet, irán a desconocidos.
 */
export async function deleteVeterinario(vetId: number): Promise<{ ok: boolean; error?: string }> {
  // Buscamos el nombre primero para loggear algo útil ("Borrado: X") en vez
  // de un ID anónimo en la auditoría.
  const rows = await getDb().select<{ nombre: string }>(
    "SELECT nombre FROM veterinarios WHERE id = ?",
    [vetId]
  );
  if (rows.length === 0) return { ok: false, error: 'El veterinario no existe.' };

  const nombre = rows[0].nombre;
  await getDb().execute("DELETE FROM veterinarios WHERE id = ?", [vetId]);
  await logEvent('deleteVeterinario', `Borrado: ${nombre}`, 'warn');
  return { ok: true };
}

export async function setMoroso(vetId: number, moroso: boolean): Promise<void> {
  await getDb().execute(
    "UPDATE veterinarios SET moroso = ?, updated_at = ? WHERE id = ?",
    [moroso ? 1 : 0, Date.now(), vetId]
  );
}

/**
 * Actualiza los campos editables de un veterinario.
 * Si cambia el nombre, recalcula nombre_norm para mantener consistencia.
 */
export async function updateVeterinario(
  vetId: number,
  data: { nombre: string; viajanteId: number | null; saldoInicial: number; moroso: boolean; localidad?: string | null }
): Promise<{ ok: boolean; error?: string }> {
  const nombreUpper = data.nombre.trim().toUpperCase();
  if (!nombreUpper) return { ok: false, error: 'Nombre vacío.' };

  const norm = normalizarNombre(nombreUpper);

  // Chequear que el nombre normalizado no choque con otro vet
  const existing = await getDb().select<{ id: number }>(
    "SELECT id FROM veterinarios WHERE nombre_norm = ? AND id != ?",
    [norm, vetId]
  );
  if (existing.length > 0) {
    return { ok: false, error: 'Ya existe otro veterinario con ese nombre.' };
  }

  const localidad = data.localidad?.trim() ? data.localidad.trim().toUpperCase() : null;
  await getDb().execute(
    `UPDATE veterinarios
     SET nombre = ?, nombre_norm = ?, viajante_id = ?, localidad = ?, saldo_inicial = ?, moroso = ?, updated_at = ?
     WHERE id = ?`,
    [nombreUpper, norm, data.viajanteId, localidad, data.saldoInicial, data.moroso ? 1 : 0, Date.now(), vetId]
  );

  // Igual que en addVeterinario: si al renombrar este vet ahora hay
  // pagos huérfanos que coinciden con su nombre normalizado (exact o
  // subset), pasarlos a `resumen` y limpiarlos de desconocidos.
  await reconcileDesconocidosForVet(vetId, norm);

  await logEvent('updateVeterinario', `Editado: ${nombreUpper}`, 'info');
  return { ok: true };
}

/* ───── Viajantes ───── */

export async function getAllViajantes(): Promise<ViajanteRow[]> {
  return getDb().select<ViajanteRow>(
    "SELECT id, nombre, activo FROM viajantes WHERE activo = 1 ORDER BY nombre"
  );
}

export async function addViajante(nombre: string): Promise<number | null> {
  const trimmed = nombre.trim();
  if (!trimmed) return null;
  const existing = await getDb().select<{ id: number }>(
    "SELECT id FROM viajantes WHERE nombre = ?",
    [trimmed]
  );
  if (existing.length > 0) return existing[0].id;
  const r = await getDb().execute(
    "INSERT INTO viajantes (nombre, activo, created_at) VALUES (?, ?, ?)",
    [trimmed, 1, Date.now()]
  );
  return r.lastInsertId || null;
}

/* ───── KPIs ───── */

export async function getKpis(): Promise<KpiSummary> {
  // Imputado: lo que está en la tabla resumen, excluyendo morosos
  const rImp = await getDb().select<{ deuda: number; pagado: number }>(`
    SELECT
      COALESCE(SUM(r.deuda_total), 0) AS deuda,
      COALESCE(SUM(r.pagado), 0)      AS pagado
    FROM resumen r
    JOIN veterinarios v ON r.veterinario_id = v.id
    WHERE v.moroso = 0
  `);
  // Sin asignar: lo que está en desconocidos (no tienen viajante todavía)
  const rDesc = await getDb().select<{ pagado: number }>(`
    SELECT COALESCE(SUM(pagado), 0) AS pagado FROM desconocidos
  `);

  const deuda = rImp[0]?.deuda || 0;
  const cobradoImputado = rImp[0]?.pagado || 0;
  const cobradoSinAsignar = rDesc[0]?.pagado || 0;
  const totalCobrado = cobradoImputado + cobradoSinAsignar;

  return {
    deudaTotal: deuda,
    totalCobrado,
    cobradoImputado,
    cobradoSinAsignar,
    // El saldo pendiente es la deuda menos TODO lo cobrado (imputado + desconocidos).
    // Los desconocidos son plata que entró pero aún no se asignó a un viajante,
    // pero son pagos reales que reducen la deuda igual.
    saldoPendiente: deuda - totalCobrado,
    efectividad: deuda > 0 ? totalCobrado / deuda : 0,
  };
}

/* ───── Aging ───── */

export async function getAgingTotal() {
  const rows = await getDb().select<{
    al_dia: number; m3: number; m6: number; m9: number;
  }>(`
    SELECT
      COALESCE(SUM(r.aging_al_dia), 0) AS al_dia,
      COALESCE(SUM(r.aging_m3), 0)     AS m3,
      COALESCE(SUM(r.aging_m6), 0)     AS m6,
      COALESCE(SUM(r.aging_m9), 0)     AS m9
    FROM resumen r
    JOIN veterinarios v ON r.veterinario_id = v.id
    WHERE v.moroso = 0
  `);
  return {
    alDia: rows[0]?.al_dia || 0,
    m3: rows[0]?.m3 || 0,
    m6: rows[0]?.m6 || 0,
    m9: rows[0]?.m9 || 0,
  };
}

/* ───── Totales por viajante ───── */

export interface TotalesViajanteRow {
  nombre: string;
  deuda: number;
  facturado: number;
  sin_factura: number;
  pagado: number;
  saldo_pendiente: number;
}

export async function getTotalesPorViajante(): Promise<TotalesViajanteRow[]> {
  return getDb().select<TotalesViajanteRow>(`
    SELECT
      j.nombre,
      COALESCE(SUM(r.deuda_total), 0) AS deuda,
      COALESCE(SUM(r.facturado), 0)   AS facturado,
      COALESCE(SUM(r.sin_factura), 0) AS sin_factura,
      COALESCE(SUM(r.pagado), 0)      AS pagado,
      COALESCE(SUM(r.deuda_total - r.pagado), 0) AS saldo_pendiente
    FROM viajantes j
    LEFT JOIN veterinarios v ON v.viajante_id = j.id AND v.moroso = 0
    LEFT JOIN resumen      r ON r.veterinario_id = v.id
    WHERE j.activo = 1
    GROUP BY j.id, j.nombre
    HAVING COALESCE(SUM(r.deuda_total), 0) > 0
    ORDER BY deuda DESC
  `);
}

/* ───── Totales por localidad ───── */

export interface TotalesLocalidadRow {
  localidad: string;
  vets: number;
  facturado: number;
  deuda: number;
  pagado: number;
  saldo_pendiente: number;
}

/**
 * Agrupa la deuda y lo cobrado por localidad del veterinario.
 *
 * Sirve para el análisis del dashboard: "¿conviene seguir mandando análisis a
 * esta localidad?". Una localidad con mucha deuda y poco cobrado es plata
 * que no vuelve.
 *
 * Sólo entran veterinarios no morosos que tengan localidad cargada. Los que
 * todavía no tienen localidad (la mayoría al principio, hasta que el usuario
 * la complete a mano) quedan fuera; el dashboard muestra un estado vacío
 * explicando que hay que completarla.
 */
export async function getTotalesPorLocalidad(): Promise<TotalesLocalidadRow[]> {
  return getDb().select<TotalesLocalidadRow>(`
    SELECT
      v.localidad AS localidad,
      COUNT(DISTINCT CASE WHEN (r.deuda_total <> 0 OR r.facturado <> 0 OR r.sin_factura <> 0) THEN v.id END) AS vets,
      COALESCE(SUM(r.facturado), 0)   AS facturado,
      COALESCE(SUM(r.deuda_total), 0) AS deuda,
      COALESCE(SUM(r.pagado), 0)      AS pagado,
      COALESCE(SUM(r.deuda_total - r.pagado), 0) AS saldo_pendiente
    FROM veterinarios v
    LEFT JOIN resumen r ON r.veterinario_id = v.id
    WHERE v.moroso = 0
      AND v.localidad IS NOT NULL
      AND TRIM(v.localidad) != ''
    GROUP BY v.localidad
    HAVING COALESCE(SUM(r.deuda_total), 0) > 0 OR COALESCE(SUM(r.pagado), 0) > 0
    ORDER BY deuda DESC
  `);
}

/* ───── Snapshots por localidad (tendencia mes a mes) ───── */

export interface LocalidadSnapshotRow {
  year: number;
  month: number;
  localidad: string;
  facturado: number;
  deuda_total: number;
  pagado: number;
  vets: number;
}

/**
 * Captura el estado actual por localidad como snapshot del mes dado.
 * Se llama junto con el snapshot global (Historial). REPLACE para que
 * recargar el mismo mes lo sobrescriba en vez de duplicar.
 */
export async function saveLocalidadSnapshot(year: number, month: number): Promise<void> {
  const filas = await getTotalesPorLocalidad();
  const now = Date.now();
  for (const f of filas) {
    await getDb().execute(
      `INSERT OR REPLACE INTO snapshots_localidad
        (year, month, localidad, facturado, deuda_total, pagado, vets, saved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [year, month, f.localidad, f.facturado, f.deuda, f.pagado, f.vets, now]
    );
  }
}

/** Borra los snapshots por localidad de un mes (al borrar el snapshot global). */
export async function deleteLocalidadSnapshot(year: number, month: number): Promise<void> {
  await getDb().execute(
    "DELETE FROM snapshots_localidad WHERE year = ? AND month = ?",
    [year, month]
  );
}

/** Devuelve todo el histórico por localidad, ordenado cronológicamente. */
export async function getLocalidadSnapshots(): Promise<LocalidadSnapshotRow[]> {
  return getDb().select<LocalidadSnapshotRow>(
    `SELECT year, month, localidad, facturado, deuda_total, pagado, vets
     FROM snapshots_localidad
     ORDER BY year, month`
  );
}

/* ───── Pagos manuales ───── */

export interface PagoManualRow {
  id: number;
  veterinario_id: number;
  monto: number;
  nota: string | null;
  created_at: number;
}

/**
 * Cuenta cuántos pagos manuales ya tiene cargados un veterinario.
 * Se usa para avisar ("este veterinario ya tiene un pago hecho") antes de
 * cargar otro, sin impedirlo (puede ser legítimo cargar dos).
 */
export async function getPagoManualCountByVet(vetId: number): Promise<number> {
  // Sólo pagos activos (del mes en curso); los archivados son de meses cerrados.
  const rows = await getDb().select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM pagos_manuales WHERE veterinario_id = ? AND archivado = 0",
    [vetId]
  );
  return rows[0]?.n || 0;
}

/** Devuelve el id de cada veterinario con al menos un pago manual ACTIVO. */
export async function getVetIdsConPagoManual(): Promise<number[]> {
  const rows = await getDb().select<{ veterinario_id: number }>(
    "SELECT DISTINCT veterinario_id FROM pagos_manuales WHERE archivado = 0"
  );
  return rows.map((r) => r.veterinario_id);
}

/**
 * Archiva todos los pagos manuales activos: dejan de re-aplicarse al resumen.
 * Se llama al guardar el snapshot mensual (cierre de mes). Devuelve cuántos
 * archivó. Los pagos quedan guardados como registro y ya fueron capturados en
 * el snapshot de ese mes; del mes siguiente en adelante no vuelven a sumarse.
 */
export async function archivarPagosManuales(): Promise<number> {
  const activos = await getDb().select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM pagos_manuales WHERE archivado = 0"
  );
  await getDb().execute("UPDATE pagos_manuales SET archivado = 1 WHERE archivado = 0");
  return activos[0]?.n || 0;
}

/**
 * Registra un pago manual y lo suma al `pagado` del resumen del veterinario.
 *
 * El pago queda guardado en `pagos_manuales` para que sobreviva a las syncs
 * (que resetean y recalculan `resumen.pagado` desde los archivos de Drive).
 * En cada sync se vuelve a aplicar vía `reapplyPagosManuales`.
 */
export async function addPagoManual(
  vetId: number,
  monto: number,
  nota?: string | null
): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isFinite(monto) || monto <= 0) {
    return { ok: false, error: 'El monto tiene que ser mayor a cero.' };
  }
  const vet = await getDb().select<{ nombre: string }>(
    "SELECT nombre FROM veterinarios WHERE id = ?",
    [vetId]
  );
  if (vet.length === 0) return { ok: false, error: 'El veterinario no existe.' };

  await getDb().execute(
    "INSERT INTO pagos_manuales (veterinario_id, monto, nota, created_at) VALUES (?, ?, ?, ?)",
    [vetId, monto, nota?.trim() || null, Date.now()]
  );

  // Sumar el pago al resumen del vet (creando la fila si no existía).
  await sumarPagadoAlResumen(vetId, monto);

  await logEvent('addPagoManual', `Pago manual de ${fmtMonto(monto)} a ${vet[0].nombre}`, 'info');
  return { ok: true };
}

/**
 * Re-aplica TODOS los pagos manuales al `resumen.pagado`. Se llama al final de
 * cada sync, después de que cobranzas recalculó `pagado` desde los archivos,
 * para que los pagos cargados a mano no se pierdan.
 */
export async function reapplyPagosManuales(): Promise<{ aplicados: number; total: number }> {
  const db = getDb();
  // Sólo los pagos activos (del mes en curso). Los archivados pertenecen a
  // meses ya cerrados y no deben volver a sumarse al resumen.
  const pagos = await db.select<{ veterinario_id: number; monto: number }>(
    "SELECT veterinario_id, SUM(monto) AS monto FROM pagos_manuales WHERE archivado = 0 GROUP BY veterinario_id"
  );
  let total = 0;
  for (const p of pagos) {
    await sumarPagadoAlResumen(p.veterinario_id, p.monto);
    total += p.monto;
  }
  return { aplicados: pagos.length, total };
}

/**
 * Suma `delta` al `pagado` del resumen de un vet, recalculando la diferencia.
 * Si no existe fila de resumen, la crea con los demás campos en 0.
 */
async function sumarPagadoAlResumen(vetId: number, delta: number): Promise<void> {
  await getDb().execute(
    `INSERT OR REPLACE INTO resumen
      (veterinario_id, deuda_total, facturado, sin_factura, pagado, diferencia,
       aging_al_dia, aging_m3, aging_m6, aging_m9, last_sync_at)
     VALUES (
       ?,
       COALESCE((SELECT deuda_total FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT facturado FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT sin_factura FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT pagado FROM resumen WHERE veterinario_id = ?), 0) + ?,
       COALESCE((SELECT deuda_total FROM resumen WHERE veterinario_id = ?), 0) -
         (COALESCE((SELECT pagado FROM resumen WHERE veterinario_id = ?), 0) + ?),
       COALESCE((SELECT aging_al_dia FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT aging_m3 FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT aging_m6 FROM resumen WHERE veterinario_id = ?), 0),
       COALESCE((SELECT aging_m9 FROM resumen WHERE veterinario_id = ?), 0),
       ?
     )`,
    [
      vetId, vetId, vetId, vetId,
      vetId, delta,
      vetId, vetId, delta,
      vetId, vetId, vetId, vetId,
      Date.now(),
    ]
  );
}

/** Formato corto de monto para logs (sin dependencias de UI). */
function fmtMonto(n: number): string {
  return '$' + (Number(n) || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/* ───── Desconocidos ───── */

export async function getDesconocidos(): Promise<DesconocidoRow[]> {
  return getDb().select<DesconocidoRow>(
    "SELECT id, nombre, pagado, deuda, detectado_en FROM desconocidos ORDER BY pagado DESC"
  );
}

/* ───── Faltantes ───── */

export interface FaltanteRow { id: number; nombre: string; viajante: string | null; }

export async function getFaltantes(): Promise<FaltanteRow[]> {
  return getDb().select<FaltanteRow>(`
    SELECT v.id, v.nombre, j.nombre AS viajante
    FROM faltantes f
    JOIN veterinarios v ON v.id = f.veterinario_id
    LEFT JOIN viajantes j ON v.viajante_id = j.id
    WHERE v.moroso = 0
    ORDER BY j.nombre, v.nombre
  `);
}

/**
 * Recalcula la tabla `faltantes` a partir del estado ya guardado en `resumen`.
 *
 * Faltante = veterinario del maestro que NO tiene datos de comprobantes en su
 * resumen (deuda/facturado/aging en 0). Es decir, no se subió su resumen de
 * cuenta. Lo hacemos por SQL sobre lo persistido (no hace falta re-parsear los
 * archivos), así se puede recalcular también cuando la sync no baja nada nuevo.
 *
 * Nota: un vet que sólo tiene pagos (sin resumen) queda como faltante, que es
 * justo lo correcto. Un vet con resumen pero todo en 0 (sin movimientos) es un
 * caso raro y se contaría como faltante — aceptable.
 */
export async function recomputarFaltantes(): Promise<void> {
  const db = getDb();
  await db.execute("DELETE FROM faltantes");
  await db.execute(`
    INSERT INTO faltantes (veterinario_id, last_sync_at)
    SELECT v.id, (unixepoch() * 1000)
    FROM veterinarios v
    WHERE NOT EXISTS (
      SELECT 1 FROM resumen r
      WHERE r.veterinario_id = v.id
        AND (r.deuda_total <> 0 OR r.facturado <> 0 OR r.sin_factura <> 0
             OR r.aging_al_dia <> 0 OR r.aging_m3 <> 0 OR r.aging_m6 <> 0 OR r.aging_m9 <> 0)
    )
  `);
}

/**
 * Borra el registro de archivos procesados de Drive. La próxima sync va a
 * reprocesar TODOS los archivos desde cero (sin borrar datos). Sirve para
 * forzar un recálculo completo (p. ej. para regenerar discrepancias).
 */
export async function clearArchivosProcesados(): Promise<number> {
  const r = await getDb().execute("DELETE FROM archivos_procesados");
  return r.rowsAffected || 0;
}

/* ───── Discrepancias de resumen ───── */

export interface DiscrepanciaRow {
  id: number;
  veterinario: string;
  calculado: number;
  archivo: number;
  diferencia: number;
  archivo_nombre: string | null;
}

export async function getDiscrepancias(): Promise<DiscrepanciaRow[]> {
  return getDb().select<DiscrepanciaRow>(
    `SELECT id, veterinario, calculado, archivo, diferencia, archivo_nombre
     FROM discrepancias
     ORDER BY diferencia DESC`
  );
}

/* ───── Facturación mensual (snapshots por veterinario) ───── */

export interface FacturacionMensualRow {
  veterinario_id: number;
  anio: number;
  mes: number;
  facturado: number;
}

export async function getFacturacionMensual(): Promise<FacturacionMensualRow[]> {
  return getDb().select<FacturacionMensualRow>(
    "SELECT veterinario_id, anio, mes, facturado FROM facturacion_mensual ORDER BY anio, mes"
  );
}

/** Cuántos meses distintos de facturación hay guardados. */
export async function getMesesFacturadosGuardados(): Promise<number> {
  const rows = await getDb().select<{ n: number }>(
    "SELECT COUNT(DISTINCT anio * 100 + mes) AS n FROM facturacion_mensual"
  );
  return rows[0]?.n || 0;
}

export interface MesFacturadoRow { anio: number; mes: number; total: number; vets: number; }

/** Lista de meses con snapshot de facturación guardado (con su total). */
export async function getMesesFacturados(): Promise<MesFacturadoRow[]> {
  return getDb().select<MesFacturadoRow>(
    `SELECT anio, mes, COALESCE(SUM(facturado), 0) AS total, COUNT(*) AS vets
     FROM facturacion_mensual GROUP BY anio, mes ORDER BY anio, mes`
  );
}

/** Borra el snapshot de facturación de un mes. */
export async function eliminarFacturacionMes(anio: number, mes: number): Promise<void> {
  await getDb().execute("DELETE FROM facturacion_mensual WHERE anio = ? AND mes = ?", [anio, mes]);
  await logEvent('eliminarFacturacion', `Snapshot de facturación ${mes}/${anio} eliminado`, 'info');
}

/**
 * Guarda (snapshot) la facturación de un mes por veterinario. Reemplaza lo que
 * hubiera de ese mes. `rows` viene de `procesarFacturadoPeriodo`.
 */
export async function guardarFacturacionMensual(
  anio: number,
  mes: number,
  rows: Array<{ veterinarioId: number; facturado: number }>
): Promise<number> {
  const db = getDb();
  await db.execute("DELETE FROM facturacion_mensual WHERE anio = ? AND mes = ?", [anio, mes]);
  const now = Date.now();
  let n = 0;
  for (const r of rows) {
    if (!r.facturado) continue;
    await db.execute(
      "INSERT OR REPLACE INTO facturacion_mensual (veterinario_id, anio, mes, facturado, updated_at) VALUES (?, ?, ?, ?, ?)",
      [r.veterinarioId, anio, mes, r.facturado, now]
    );
    n++;
  }
  await logEvent('guardarFacturacion', `Snapshot de facturación ${mes}/${anio}: ${n} veterinarios`, 'info');
  return n;
}

/* ───── Snapshots / Historial ───── */

export async function getAllSnapshots(): Promise<SnapshotRow[]> {
  return getDb().select<SnapshotRow>(
    "SELECT id, year, month, deuda_total, total_pagado, saldo_pendiente, efectividad, nota, saved_at FROM snapshots ORDER BY year, month"
  );
}

export async function saveSnapshot(s: {
  year: number; month: number;
  deudaTotal: number; totalPagado: number; saldoPendiente: number; efectividad: number;
  nota?: string;
}): Promise<void> {
  await getDb().execute(
    `INSERT OR REPLACE INTO snapshots (year, month, deuda_total, total_pagado, saldo_pendiente, efectividad, nota, saved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [s.year, s.month, s.deudaTotal, s.totalPagado, s.saldoPendiente, s.efectividad, s.nota || null, Date.now()]
  );
}

export async function deleteSnapshot(year: number, month: number): Promise<void> {
  await getDb().execute("DELETE FROM snapshots WHERE year = ? AND month = ?", [year, month]);
}

/* ───── Logs ───── */

export async function getLogs(limit = 200): Promise<LogRow[]> {
  return getDb().select<LogRow>(
    "SELECT id, fecha, funcion, mensaje, nivel FROM logs ORDER BY fecha DESC LIMIT ?",
    [limit]
  );
}

export async function logEvent(funcion: string, mensaje: string, nivel: 'info' | 'warn' | 'error' = 'info'): Promise<void> {
  try {
    await getDb().execute(
      "INSERT INTO logs (fecha, funcion, mensaje, nivel) VALUES (?, ?, ?, ?)",
      [Date.now(), funcion, mensaje, nivel]
    );
  } catch {
    // no romper la app por un error de log
  }
}

export async function clearLogs(): Promise<void> {
  await getDb().execute("DELETE FROM logs");
}

/* ───── Config (clave/valor) ───── */

/* ───── Duplicados ───── */

export interface DuplicadoRow {
  id: number;
  tipo: 'resumen' | 'pago' | 'archivo';
  descripcion: string;
  detalles: string | null;
}

export async function getDuplicados(tipo?: 'resumen' | 'pago' | 'archivo'): Promise<DuplicadoRow[]> {
  if (tipo) {
    return getDb().select<DuplicadoRow>(
      "SELECT id, tipo, descripcion, detalles FROM duplicados WHERE tipo = ? ORDER BY descripcion",
      [tipo]
    );
  }
  return getDb().select<DuplicadoRow>(
    "SELECT id, tipo, descripcion, detalles FROM duplicados ORDER BY tipo, descripcion"
  );
}

/* ───── Mantenimiento ───── */

/**
 * Borra TODOS los datos y deja la app como recién instalada.
 * Borra todas las tablas, no el schema (no toca migraciones).
 * Después de llamar esto, hay que recargar la app para que se dispare
 * el seeder de nuevo (o cargar archivos reales).
 */
export async function resetDatabase(): Promise<void> {
  const tables = [
    'duplicados', 'archivos_procesados', 'pagos_manuales', 'discrepancias', 'facturacion_mensual',
    'faltantes', 'desconocidos', 'resumen', 'snapshots', 'snapshots_localidad', 'logs',
    'veterinarios', 'viajantes', 'config',
  ];
  for (const t of tables) {
    await getDb().execute(`DELETE FROM ${t}`);
  }
}

export async function getConfigValue<T>(key: string, defaultValue: T): Promise<T> {
  const rows = await getDb().select<{ value: string }>(
    "SELECT value FROM config WHERE key = ?",
    [key]
  );
  if (rows.length === 0) return defaultValue;
  try {
    return JSON.parse(rows[0].value) as T;
  } catch {
    return defaultValue;
  }
}

export async function setConfigValue(key: string, value: unknown): Promise<void> {
  await getDb().execute(
    "INSERT OR REPLACE INTO config (key, value, updated_at) VALUES (?, ?, ?)",
    [key, JSON.stringify(value), Date.now()]
  );
}
