/**
 * Módulo de sincronización con Drive.
 *
 * Flujo del botón "Sincronizar ahora":
 *   1. Verificar credenciales (si no hay → error claro).
 *   2. Listar archivos de las dos carpetas (resúmenes y cobranzas).
 *   3. Descargar uno por uno.
 *   4. Parsear con SheetJS (XLSX, XLS, CSV).
 *   5. Para cobranzas: extraer veterinario + monto, buscar match en maestro,
 *      lo que no matchea va a la tabla `desconocidos`.
 *   6. Para resúmenes: en esta versión solo logueamos cuántos archivos se
 *      bajaron. El parser completo (FC/DI/ND/NC con aging) va en la fase 5.
 *   7. Loguear todo el proceso en la tabla `logs`.
 *   8. Devolver un resumen estructurado para que la UI muestre toast.
 */

import { listFolder, downloadFile, base64ToBytes, DriveFile } from './drive';
import { getDriveCredentialsJson } from '../store/config';
import { useConfig } from '../store/config';
import { getDb } from './db';
import { normalizarNombre, limpiarMonto, calcularTramoAging, parsearFechaArg } from './normalizar';
import { logEvent, reapplyPagosManuales, recomputarFaltantes } from './repository';

/*
  xlsx pesa ~400KB minified. Antes lo importábamos estático (`import * as XLSX`),
  lo que lo metía en el bundle inicial aunque no se use hasta apretar "Sincronizar".
  Ahora lo cargamos lazy y lo cacheamos. La primera sync paga ~30-50ms extra
  de descarga del chunk; las siguientes son instantáneas. A cambio, el arranque
  de la app es ~400KB más liviano.
*/
type XlsxModule = typeof import('xlsx');
let xlsxCache: XlsxModule | null = null;
async function getXLSX(): Promise<XlsxModule> {
  if (!xlsxCache) {
    xlsxCache = await import('xlsx');
  }
  return xlsxCache;
}

/*
  Cantidad de descargas simultáneas contra Drive. Antes los archivos se bajaban
  uno por uno (con dos llamadas HTTP cada uno: metadata + contenido), por eso
  248 resúmenes tardaban ~20 minutos. Ahora bajamos en paralelo y, además, el
  backend saltea la llamada de metadata (le pasamos mimeType/name del listado).
  8 es un punto razonable: suficiente paralelismo para saturar la red sin que
  Google empiece a devolver 429 (rate limit).
*/
const DOWNLOAD_CONCURRENCY = 8;

/** Resultado de bajar+parsear un archivo: o trae las filas, o el error. */
interface ArchivoParseado {
  f: DriveFile;
  filas: unknown[][] | null;
  error?: string;
}

/**
 * Ejecuta `fn` sobre `items` con como mucho `concurrency` tareas en vuelo a la
 * vez, preservando el orden del array de salida. Es un pool de workers simple:
 * cada worker toma el siguiente índice libre hasta que no quedan.
 */
async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  };
  const n = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}

/**
 * Baja y parsea todos los archivos en paralelo (pool de concurrencia).
 * Los errores por archivo no cortan el resto: quedan en `.error` para que el
 * llamador los registre. El orden de salida coincide con el de entrada.
 */
async function descargarYParsear(creds: string, files: DriveFile[]): Promise<ArchivoParseado[]> {
  return mapPool(files, DOWNLOAD_CONCURRENCY, async (f) => {
    try {
      const dl = await downloadFile(creds, f.id, f.mimeType, f.name);
      const bytes = base64ToBytes(dl.contentB64);
      const filas = await parseSpreadsheet(bytes, f.name);
      return { f, filas };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return { f, filas: null, error: msg };
    }
  });
}

export interface SyncResult {
  ok: boolean;
  startedAt: number;
  finishedAt: number;
  archivosResumenes: number;
  archivosCobranzas: number;
  pagosProcesados: number;
  desconocidosDetectados: number;
  duplicadosDetectados: number;
  /** Clientes con resumen procesado (cierra al menos una vez `cerrarClienteActual`). */
  clientesResumenProcesados: number;
  /** Clientes donde el total calculado difiere del "TOTAL GENERAL CLIENTE" del archivo. */
  discrepanciasDetectadas: number;
  /**
   * `true` cuando Drive no devolvió ningún archivo nuevo ni modificado desde la
   * última sync (todos los `drive_file_id` + `modifiedTime` coinciden con la
   * tabla `archivos_procesados`). En ese caso se evita la descarga y el parseo:
   * sólo se refresca la vista. Útil para que el botón "Sincronizar ahora" sea
   * barato cuando no hay cambios reales.
   */
  noChanges: boolean;
  errores: string[];
}

/* ───── Sincronización principal ───── */

export async function syncFromDrive(): Promise<SyncResult> {
  const startedAt = Date.now();
  const errores: string[] = [];
  const result: SyncResult = {
    ok: false,
    startedAt,
    finishedAt: 0,
    archivosResumenes: 0,
    archivosCobranzas: 0,
    pagosProcesados: 0,
    desconocidosDetectados: 0,
    duplicadosDetectados: 0,
    clientesResumenProcesados: 0,
    discrepanciasDetectadas: 0,
    noChanges: false,
    errores,
  };

  try {
    // 1. Validar que tenemos credenciales y carpetas
    const creds = await getDriveCredentialsJson();
    if (!creds) {
      throw new Error('No hay credenciales de Drive configuradas. Andá a Configuración → Carpetas Drive.');
    }
    const cfg = useConfig.getState();
    if (!cfg.driveFolderResumenes || !cfg.driveFolderCobranzas) {
      throw new Error('Faltan los IDs de las carpetas de Drive. Andá a Configuración → Carpetas Drive.');
    }

    // Separador visual entre runs en la tabla de logs — los snapshots viejos
    // siguen guardados (para auditoría), pero esta línea ayuda a identificar
    // de un vistazo qué entradas corresponden a cada sync.
    const ts = new Date().toLocaleString('es-AR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    // Limpiamos los logs viejos: cada sync deja sólo sus propios mensajes, así
    // la tabla de logs no se llena con el tiempo.
    await getDb().execute("DELETE FROM logs");
    await logEvent('syncFromDrive', `═══════ SYNC INICIADA · ${ts} ═══════`, 'info');

    // 2. Listar archivos en paralelo
    const [filesRes, filesCob] = await Promise.all([
      listFolder(creds, cfg.driveFolderResumenes).catch((e) => {
        errores.push(`Listando carpeta resúmenes: ${e.message || e}`);
        return [] as DriveFile[];
      }),
      listFolder(creds, cfg.driveFolderCobranzas).catch((e) => {
        errores.push(`Listando carpeta cobranzas: ${e.message || e}`);
        return [] as DriveFile[];
      }),
    ]);

    result.archivosResumenes = filesRes.length;
    result.archivosCobranzas = filesCob.length;
    await logEvent('syncFromDrive',
      `Encontrados: ${filesRes.length} resúmenes, ${filesCob.length} cobranzas en Drive`,
      'info'
    );

    // 2.5. Detección rápida: ¿hay algo nuevo o modificado?
    //      Si todos los archivos listados ya están en `archivos_procesados`
    //      con el mismo `modifiedTime` y `tamano`, no hay nada que hacer —
    //      el botón se comporta como un simple "refresh" de la UI.
    //
    //      Sólo aplicamos el early-exit si Drive devolvió por lo menos un archivo
    //      (si las dos carpetas están vacías, dejamos que el flujo normal lo
    //      registre y limpie estado por si quedaron datos viejos).
    if (errores.length === 0 && (filesRes.length + filesCob.length) > 0) {
      const hayCambios = await hayArchivosNuevosOModificados([...filesRes, ...filesCob]);
      if (!hayCambios) {
        // Aunque no haya archivos nuevos, igual le damos una pasada a la
        // tabla `desconocidos` contra el maestro actual. Si el usuario
        // agregó vets desde la última sync — o si los había agregado con
        // una versión vieja de la app que tenía matching unidireccional —
        // esta pasada los saca de "Sin viajante asignado" y suma su pagado
        // al resumen del vet correspondiente. Es la diferencia entre "le
        // doy actualizar y siguen apareciendo" (lo que reportaba el
        // usuario) y "le doy actualizar y se reflejan los cambios del
        // maestro".
        const { reconcileAllDesconocidos } = await import('./repository');
        const rec = await reconcileAllDesconocidos();
        if (rec.moved > 0) {
          await logEvent('syncFromDrive',
            `Reconciliados ${rec.moved} pagos huérfanos contra el maestro actual`,
            'info'
          );
        }

        // Aunque no haya archivos nuevos, recalculamos los faltantes desde lo
        // ya guardado en `resumen` (barato, sin re-parsear). Así la vista
        // queda correcta aunque el usuario sólo apriete "Sincronizar".
        await recomputarFaltantes();

        result.ok = true;
        result.noChanges = true;
        result.finishedAt = Date.now();
        const dur = ((result.finishedAt - startedAt) / 1000).toFixed(1);
        await logEvent('syncFromDrive',
          `Sin cambios en Drive (${filesRes.length + filesCob.length} archivos ya procesados) · ${dur}s`,
          'info'
        );
        await logEvent('syncFromDrive', `═══════ SYNC FINALIZADA (sin cambios) ═══════`, 'info');
        return result;
      }
    }

    // Reseteamos `pagado` y `diferencia` para todos los vets antes de procesar.
    // Así estos campos siempre reflejan lo que viene de los archivos de esta sync,
    // no quedan datos viejos colgados de syncs anteriores.
    // Lo hacemos *después* del early-exit para no tocar la DB si no hay cambios.
    await getDb().execute(
      "UPDATE resumen SET pagado = 0, diferencia = deuda_total"
    );

    // 3. Procesar cobranzas (es lo más útil hoy: detecta DESCONOCIDOS reales)
    if (filesCob.length > 0) {
      await procesarArchivosCobranzas(creds, filesCob, result, errores);
    }

    // 4. Procesar resúmenes de cuenta
    if (filesRes.length > 0) {
      await procesarArchivosResumenes(creds, filesRes, result, errores);
    }

    // 5. Re-aplicar pagos manuales. El reset del paso 2.5 puso `pagado = 0`
    //    y cobranzas lo recalculó desde los archivos; los pagos cargados a
    //    mano viven en `pagos_manuales` y se vuelven a sumar acá para que no
    //    se pierdan en cada sync.
    try {
      const pm = await reapplyPagosManuales();
      if (pm.aplicados > 0) {
        await logEvent('syncFromDrive',
          `Re-aplicados ${pm.aplicados} pagos manuales (${pm.total.toLocaleString('es-AR')})`,
          'info'
        );
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      errores.push(`Re-aplicando pagos manuales: ${msg}`);
    }

    result.ok = errores.length === 0;
    result.finishedAt = Date.now();
    const dur = ((result.finishedAt - startedAt) / 1000).toFixed(1);
    await logEvent('syncFromDrive',
      `Sincronización ${result.ok ? 'exitosa' : 'con errores'} en ${dur}s · ${result.pagosProcesados} pagos · ${result.clientesResumenProcesados} resúmenes · ${result.desconocidosDetectados} desconocidos · ${result.duplicadosDetectados} duplicados · ${result.discrepanciasDetectadas} discrepancias`,
      result.ok ? 'info' : 'warn'
    );
    await logEvent('syncFromDrive', `═══════ SYNC FINALIZADA ═══════`, 'info');

    return result;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    errores.push(msg);
    await logEvent('syncFromDrive', `ERROR: ${msg}`, 'error');
    result.finishedAt = Date.now();
    return result;
  }
}

/* ───── Detección de cambios ───── */

/**
 * Devuelve `true` si por lo menos uno de los archivos listados de Drive es nuevo
 * (no está en `archivos_procesados`) o cambió desde la última sync (distinto
 * `modifiedTime` o `tamano`).
 *
 * También devuelve `true` cuando la tabla está vacía: la primera sync siempre
 * tiene que procesar todo.
 *
 * Si en Drive desaparecieron archivos que antes existían, NO lo consideramos
 * "cambio" — el archivo procesado anterior sigue sirviendo como histórico,
 * y un refresh manual evita corridas innecesarias. Si querés re-procesar todo,
 * se borra la tabla desde Configuración (o se hace doble sync).
 */
async function hayArchivosNuevosOModificados(files: DriveFile[]): Promise<boolean> {
  const db = getDb();
  const procesados = await db.select<{
    drive_file_id: string;
    fecha_archivo: string | null;
    tamano: number | null;
  }>(
    "SELECT drive_file_id, fecha_archivo, tamano FROM archivos_procesados"
  );

  // Primera sync — siempre hay cambios.
  if (procesados.length === 0) return true;

  const byId = new Map<string, { modifiedTime: string | null; tamano: number | null }>();
  for (const p of procesados) {
    byId.set(p.drive_file_id, {
      modifiedTime: p.fecha_archivo,
      tamano: p.tamano,
    });
  }

  for (const f of files) {
    const prev = byId.get(f.id);
    if (!prev) return true;                                            // archivo nuevo
    if ((prev.modifiedTime || '') !== (f.modifiedTime || '')) return true; // modificado
    const sizeNow = parseInt(f.size || '0') || 0;
    const sizeBefore = prev.tamano || 0;
    if (sizeNow !== sizeBefore) return true;                           // mismo modifiedTime pero size cambió
  }
  return false;
}

/* ───── Procesamiento de archivos de cobranzas ───── */

/**
 * Busca la fila de encabezado del archivo de cobranzas y devuelve los índices
 * de las columnas que nos importan: ORIGEN (donde dice "VENTA"), RAZON SOCIAL
 * (nombre del vet) e IMPORTE PAGO (el monto).
 *
 * Se hace por nombre de columna —no por posición fija— porque los exports del
 * sistema contable cambian el layout entre versiones (a veces "VENTA" cae en
 * la primera columna, a veces en la segunda). Antes el parser asumía posiciones
 * fijas y, cuando el layout cambiaba, descartaba TODAS las filas → pagos en 0.
 *
 * Devuelve null si no encuentra un encabezado reconocible (ahí el llamador usa
 * el layout viejo como fallback).
 */
function detectarColumnasCobranza(
  filas: unknown[][]
): { origen: number; nombre: number; importe: number } | null {
  // El encabezado suele estar en las primeras ~15 filas.
  const limite = Math.min(filas.length, 15);
  for (let i = 0; i < limite; i++) {
    const row = filas[i];
    if (!row) continue;
    const upper = row.map((c) => String(c ?? '').trim().toUpperCase());
    const origen = upper.indexOf('ORIGEN');
    if (origen === -1) continue;
    let nombre = upper.indexOf('RAZON SOCIAL');
    if (nombre === -1) nombre = upper.findIndex((c) => c.includes('RAZON'));
    const importe = upper.findIndex((c) => c.includes('IMPORTE'));
    if (nombre !== -1 && importe !== -1) {
      return { origen, nombre, importe };
    }
  }
  return null;
}

async function procesarArchivosCobranzas(
  creds: string,
  files: DriveFile[],
  result: SyncResult,
  errores: string[]
): Promise<void> {
  const db = getDb();

  // Acumulador: nombre_norm → { nombre_original, monto_total, archivos_donde_aparece }
  const pagos = new Map<string, {
    nombre: string;
    monto: number;
    archivos: Array<{ archivo: string; monto: number }>;
  }>();

  // Para detectar archivos duplicados (mismo file_id ya procesado en sync anterior)
  const archivosVistosAhora = new Set<string>();

  // Descarga + parseo en paralelo; el acumulado se hace después en orden.
  const parseados = await descargarYParsear(creds, files);

  for (const item of parseados) {
    const f = item.f;
    if (item.error || !item.filas) {
      errores.push(`Procesando ${f.name}: ${item.error || 'no se pudo leer'}`);
      await logEvent('procesarCobranzas', `ERROR en ${f.name}: ${item.error || 'no se pudo leer'}`, 'error');
      continue;
    }
    try {
      const filas = item.filas;

      // Detectar en qué columnas están ORIGEN / RAZON SOCIAL / IMPORTE PAGO
      // leyendo el encabezado del archivo. Los exports del sistema contable
      // cambian el layout (a veces VENTA va en la col 0, a veces en la 1), así
      // que NO podemos depender de posiciones fijas. Si no se encuentra el
      // encabezado, caemos al layout viejo.
      const cols = detectarColumnasCobranza(filas);

      // Acumular pagos por vet, registrando en qué archivo aparecen
      let pagosArchivo = 0;
      const vistosEnEsteArchivo = new Set<string>();
      for (const row of filas) {
        if (!row || row.length === 0) continue;

        let nombre: string;
        let monto: number;
        if (cols) {
          if (String(row[cols.origen] ?? '').trim().toUpperCase() !== 'VENTA') continue;
          nombre = String(row[cols.nombre] ?? '').trim();
          monto = limpiarMonto(row[cols.importe]);
        } else {
          // Layout viejo (sin encabezado reconocible)
          if (String(row[1] ?? '').trim().toUpperCase() !== 'VENTA') continue;
          nombre = String(row[5] ?? '').trim();
          monto = limpiarMonto(row[15]);
          if (monto === 0) monto = limpiarMonto(row[14]);
          if (monto === 0) monto = limpiarMonto(row[16]);
        }
        if (!nombre) continue;
        if (monto === 0) continue;

        const norm = normalizarNombre(nombre);
        const existing = pagos.get(norm);
        if (existing) {
          existing.monto += monto;
          // ¿Es la primera vez que aparece este vet en este archivo?
          if (!vistosEnEsteArchivo.has(norm)) {
            existing.archivos.push({ archivo: f.name, monto });
          } else {
            // Aparece más de una vez en el mismo archivo: sumamos al último registro
            existing.archivos[existing.archivos.length - 1].monto += monto;
          }
        } else {
          pagos.set(norm, {
            nombre,
            monto,
            archivos: [{ archivo: f.name, monto }],
          });
        }
        vistosEnEsteArchivo.add(norm);
        pagosArchivo++;
      }
      // (sin log por archivo)
      result.pagosProcesados += pagosArchivo;

      // Registrar archivo como procesado (REPLACE por si era el segundo intento)
      await db.execute(
        `INSERT OR REPLACE INTO archivos_procesados
         (drive_file_id, nombre, tipo, tamano, fecha_archivo, contenido_hash, procesado_at)
         VALUES (?, ?, 'cobranza', ?, ?, ?, ?)`,
        [f.id, f.name, parseInt(f.size || '0'), f.modifiedTime || null, null, Date.now()]
      );
      archivosVistosAhora.add(f.id);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      errores.push(`Procesando ${f.name}: ${msg}`);
      await logEvent('procesarCobranzas', `ERROR en ${f.name}: ${msg}`, 'error');
    }
  }

  // Detección de duplicados: si un vet aparece en > 1 archivo, es sospechoso
  await db.execute("DELETE FROM duplicados WHERE tipo = 'pago'");
  for (const [norm, p] of pagos.entries()) {
    if (p.archivos.length > 1) {
      const detalles = p.archivos.map((a) =>
        `${a.archivo}: ${a.monto.toLocaleString('es-AR')}`
      ).join(' · ');
      await db.execute(
        `INSERT INTO duplicados (tipo, nombre_norm, descripcion, detalles, detectado_at)
         VALUES (?, ?, ?, ?, ?)`,
        [
          'pago',
          norm,
          `${p.nombre} aparece en ${p.archivos.length} archivos`,
          detalles,
          Date.now(),
        ]
      );
      result.duplicadosDetectados++;
    }
  }

  // Match contra maestro
  await aplicarPagosYDetectarDesconocidos(pagos, result);
}

/* ───── Matching contra el maestro y persistencia ───── */

async function aplicarPagosYDetectarDesconocidos(
  pagos: Map<string, { nombre: string; monto: number }>,
  result: SyncResult
): Promise<void> {
  const db = getDb();

  // Cargar todos los nombres normalizados del maestro de una sola vez
  const maestro = await db.select<{ id: number; nombre_norm: string }>(
    "SELECT id, nombre_norm FROM veterinarios"
  );
  const idsByNorm = new Map<string, number>();
  // También guardamos las palabras de cada vet para hacer subset-matching
  // BIDIRECCIONAL (ver más abajo). Esto cubre los dos casos que se dan en la
  // práctica:
  //  – Maestro tiene "Moscoloni Emilio" pero la cobranza viene larga
  //    "MOSCOLONI EMILIO ADRIAN" → words(vet) ⊆ words(pago).
  //  – Maestro tiene "Moscoloni Emilio Adrian" (nombre completo) pero la
  //    cobranza viene corta "MOSCOLONI EMILIO" → words(pago) ⊆ words(vet).
  // Antes el matching era unidireccional y el segundo caso no se cubría: el
  // vet quedaba apareciendo en "Sin viajante asignado" por más que el
  // usuario lo cargara, y cada sync que pasara lo volvía a tirar a
  // desconocidos. Exige ambos lados con ≥2 palabras para evitar falsos
  // positivos del estilo "LOPEZ" matcheando contra "ANA LOPEZ".
  // Cuando hay múltiples vets candidatos gana el más específico (más
  // palabras coincidentes).
  const vetsConPalabras = maestro.map((v) => ({
    id: v.id,
    norm: v.nombre_norm,
    words: new Set(v.nombre_norm.split(' ').filter(Boolean)),
  }));
  for (const v of maestro) idsByNorm.set(v.nombre_norm, v.id);

  // Limpiar tabla de desconocidos antes de reescribirla
  await db.execute("DELETE FROM desconocidos");

  // Primer pase: resolver cada pago contra el maestro y agregar montos. Si
  // dos pagos distintos del archivo terminan matcheando al mismo vet vía
  // subset (poco frecuente pero posible — p. ej. "MOSCOLONI EMILIO" y
  // "MOSCOLONI EMILIO ADRIAN" como filas separadas en cobranzas, ambas
  // resolviendo al vet "MOSCOLONI EMILIO" del maestro), tenemos que sumar
  // sus montos en vez de pisarnos con INSERT OR REPLACE en cada iteración.
  const pagosPorVet = new Map<number, number>();
  const desconocidosPendientes: Array<{ norm: string; nombre: string; monto: number }> = [];

  for (const [norm, p] of pagos.entries()) {
    // Exact match primero (rápido)
    let vetId: number | undefined = idsByNorm.get(norm);
    if (!vetId) {
      // Subset-match BIDIRECCIONAL por palabras. Ganador: el vet con más
      // palabras coincidentes (más específico).
      const pagoWords = new Set(norm.split(' ').filter(Boolean));
      let bestScore = 0;
      for (const vet of vetsConPalabras) {
        // Ambos lados ≥2 palabras
        if (vet.words.size < 2 || pagoWords.size < 2) continue;
        // ¿vet.words ⊆ pago.words?
        let vetInPago = true;
        for (const w of vet.words) {
          if (!pagoWords.has(w)) { vetInPago = false; break; }
        }
        // ¿pago.words ⊆ vet.words?
        let pagoInVet = true;
        for (const w of pagoWords) {
          if (!vet.words.has(w)) { pagoInVet = false; break; }
        }
        if (!vetInPago && !pagoInVet) continue;
        // Score: cantidad de palabras compartidas. En match unidireccional
        // eso equivale al min(|vet|, |pago|); en match bidireccional
        // (subset perfecto en alguna dirección) coincide con la cardinalidad
        // del lado más chico. Más palabras compartidas = match más fuerte.
        const score = Math.min(vet.words.size, pagoWords.size);
        if (score > bestScore) {
          bestScore = score;
          vetId = vet.id;
        }
      }
    }
    if (vetId) {
      pagosPorVet.set(vetId, (pagosPorVet.get(vetId) ?? 0) + p.monto);
    } else {
      desconocidosPendientes.push({ norm, nombre: p.nombre, monto: p.monto });
    }
  }

  // Segundo pase: aplicar los pagos agregados a la tabla resumen
  for (const [vetId, monto] of pagosPorVet.entries()) {
    await db.execute(
      `INSERT OR REPLACE INTO resumen
        (veterinario_id, deuda_total, facturado, sin_factura, pagado, diferencia,
         aging_al_dia, aging_m3, aging_m6, aging_m9, last_sync_at)
       VALUES (
         ?,
         COALESCE((SELECT deuda_total FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT facturado FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT sin_factura FROM resumen WHERE veterinario_id = ?), 0),
         ?,
         COALESCE((SELECT deuda_total FROM resumen WHERE veterinario_id = ?), 0) - ?,
         COALESCE((SELECT aging_al_dia FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT aging_m3 FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT aging_m6 FROM resumen WHERE veterinario_id = ?), 0),
         COALESCE((SELECT aging_m9 FROM resumen WHERE veterinario_id = ?), 0),
         ?
       )`,
      [
        vetId, vetId, vetId, vetId, monto, vetId, monto,
        vetId, vetId, vetId, vetId, Date.now(),
      ]
    );
  }

  // Y los desconocidos que sobraron
  for (const d of desconocidosPendientes) {
    await db.execute(
      `INSERT OR REPLACE INTO desconocidos
        (nombre, nombre_norm, pagado, deuda, detectado_en, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [d.nombre, d.norm, d.monto, 0, 'cobranzas', Date.now()]
    );
    result.desconocidosDetectados++;
  }
}

/* ───── Parser de XLSX/XLS/CSV ───── */

/**
 * Convierte un archivo binario (XLSX/XLS) o CSV en una matriz de filas.
 * Equivalente al `leerArchivo` del Apps Script.
 *
 * Async porque para XLSX/XLS lazy-loadea el módulo `xlsx`. Para CSV/TSV
 * la conversión es sincrónica pero conservamos la firma async para no
 * tener que ramificar el flow en los callsites.
 */
async function parseSpreadsheet(bytes: Uint8Array, fileName: string): Promise<unknown[][]> {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'csv' || ext === 'tsv') {
    // Texto plano
    const text = new TextDecoder('utf-8').decode(bytes);
    const sep = ext === 'tsv' ? '\t' : (text.split('\n')[0]?.includes(';') ? ';' : ',');
    return text
      .split(/\r?\n/)
      .map((line) => parseCsvLine(line, sep));
  }
  // XLSX/XLS — carga lazy de la lib
  const XLSX = await getXLSX();
  const wb = XLSX.read(bytes, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  const json = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' });
  return json;
}

function parseCsvLine(line: string, sep: string): string[] {
  // Parser CSV simple con manejo de comillas dobles.
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') { inQuotes = false; }
      else cur += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === sep) { out.push(cur); cur = ''; }
      else cur += c;
    }
  }
  out.push(cur);
  return out;
}

/* ═════════════════════════════════════════════════════════════════
   PARSER DE RESÚMENES DE CUENTA
   ─────────────────────────────────────────────────────────────────
   Port literal del `procesarResumenesCuenta` del Apps Script
   original. La lógica de descuento de notas de crédito sobre
   buckets de aging (FIFO por antigüedad inversa), la detección
   de discrepancias contra el "TOTAL GENERAL CLIENTE", y todas las
   variantes de comprobantes (FC, DI, ND, NC, REC, CI, SALDO ANTERIOR)
   se mantienen exactamente como estaban.
   ═════════════════════════════════════════════════════════════════ */

interface FilaResumen {
  viajante: string;
  veterinario: string;
  totalGeneral: number;
  netFacturado: number;
  netSinFactura: number;
  estado: string;        // '' | 'INACTIVO' (moroso)
  aging0: number;
  aging3: number;
  aging6: number;
  aging9: number;
}

async function procesarArchivosResumenes(
  creds: string,
  files: DriveFile[],
  result: SyncResult,
  errores: string[],
): Promise<void> {
  const db = getDb();
  const hoy = new Date();

  // Las discrepancias se recalculan en cada sync: limpiamos las anteriores.
  await db.execute("DELETE FROM discrepancias");

  // 1. Cargar mapeo nombre_norm → { viajante, moroso, vetId }.
  //    Reemplaza a los `mapaViajeros`/`mapaEstados` del Apps Script.
  const maestro = await db.select<{
    id: number; nombre_norm: string; viajante: string | null; moroso: number;
  }>(`
    SELECT v.id, v.nombre_norm, j.nombre AS viajante, v.moroso
    FROM veterinarios v
    LEFT JOIN viajantes j ON v.viajante_id = j.id
  `);
  const mapaMaestro = new Map<string, { vetId: number; viajante: string; moroso: boolean }>();
  for (const m of maestro) {
    mapaMaestro.set(m.nombre_norm, {
      vetId: m.id,
      viajante: m.viajante || 'DESCONOCIDO',
      moroso: m.moroso === 1,
    });
  }

  // 2. Acumulador de filas de resumen por veterinario.
  //    Si un mismo veterinario aparece en > 1 archivo (resúmenes
  //    duplicados), guardamos en qué archivos lo vimos para marcar el duplicado.
  const filasPorVet = new Map<string, { fila: FilaResumen; archivos: string[] }>();

  // Estado del procesamiento (equivale a las variables `veteActual`, `totalFC`, etc.
  // del Apps Script). Las encapsulo en un objeto para que sean fáciles de resetear.
  interface EstadoCliente {
    veteActual: string;
    totalFC: number;
    totalDI: number;
    totalNC: number;
    totalArchivoCliente: number | null;
    aging0: number;
    aging3: number;
    aging6: number;
    aging9: number;
  }
  const nuevoEstado = (): EstadoCliente => ({
    veteActual: '',
    totalFC: 0, totalDI: 0, totalNC: 0,
    totalArchivoCliente: null,
    aging0: 0, aging3: 0, aging6: 0, aging9: 0,
  });

  // 3. Función "cerrar cliente actual" — equivalente a `cerrarClienteActual()`
  //    del Apps Script. Aplica el descuento de NC sobre buckets, valida
  //    discrepancias, y pushea la fila al acumulador.
  const cerrarClienteActual = async (estado: EstadoCliente, currentFile: string) => {
    if (!estado.veteActual) return;

    const nv = normalizarNombre(estado.veteActual);
    const totalGeneral = estado.totalFC + estado.totalDI - estado.totalNC;

    // Validación contra el "TOTAL GENERAL CLIENTE" del archivo
    if (estado.totalArchivoCliente !== null) {
      const diff = Math.abs(totalGeneral - estado.totalArchivoCliente);
      if (diff > 1) {
        await logEvent('procesarResumenes',
          `⚠️ Discrepancia en cliente ${estado.veteActual} (archivo: ${currentFile}): ` +
          `Calculado $${totalGeneral.toFixed(2)} vs Archivo $${estado.totalArchivoCliente.toFixed(2)} ` +
          `| Diferencia: $${diff.toFixed(2)}`,
          'warn'
        );
        // Guardamos la discrepancia para mostrarla como tarjeta en Faltantes.
        await db.execute(
          `INSERT INTO discrepancias
            (veterinario, nombre_norm, calculado, archivo, diferencia, archivo_nombre, detectado_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [estado.veteActual, nv, totalGeneral, estado.totalArchivoCliente, diff, currentFile, Date.now()]
        );
        result.discrepanciasDetectadas++;
      }
    }

    // Descuento de NC sobre facturado / sin factura (idéntico al original)
    let creditoSubt = estado.totalNC;
    const descuentoFC = Math.min(creditoSubt, estado.totalFC);
    const netFacturado = estado.totalFC - descuentoFC;
    creditoSubt -= descuentoFC;

    const descuentoDI = Math.min(creditoSubt, estado.totalDI);
    const netSinFactura = estado.totalDI - descuentoDI;

    // Descuento de NC sobre buckets de aging — del más viejo al más nuevo
    let creditoAging = estado.totalNC;

    const d9 = Math.min(creditoAging, estado.aging9);
    estado.aging9 -= d9;
    creditoAging -= d9;

    const d6 = Math.min(creditoAging, estado.aging6);
    estado.aging6 -= d6;
    creditoAging -= d6;

    const d3 = Math.min(creditoAging, estado.aging3);
    estado.aging3 -= d3;
    creditoAging -= d3;

    const d0 = Math.min(creditoAging, estado.aging0);
    estado.aging0 -= d0;
    creditoAging -= d0;

    // Ajuste de redondeo (idem original): si hay un delta chico vs total general,
    // lo sumamos al bucket más viejo
    const sumaAging = estado.aging0 + estado.aging3 + estado.aging6 + estado.aging9;
    const deltaRed = totalGeneral - sumaAging;
    if (Math.abs(deltaRed) > 0.005 && Math.abs(deltaRed) < 1) {
      estado.aging9 += deltaRed;
    }

    // Resolver viajante y estado vía SQLite
    const m = mapaMaestro.get(nv);
    const viajante = m?.viajante || 'DESCONOCIDO';
    const estadoCliente = m?.moroso ? 'INACTIVO' : '';

    const fila: FilaResumen = {
      viajante,
      veterinario: estado.veteActual,
      totalGeneral,
      netFacturado,
      netSinFactura,
      estado: estadoCliente,
      aging0: estado.aging0,
      aging3: estado.aging3,
      aging6: estado.aging6,
      aging9: estado.aging9,
    };

    // Acumulación: si el cliente ya apareció antes (mismo archivo o anterior),
    // marcamos como duplicado. La fila más reciente reemplaza la vieja
    // (consistente con el AppScript donde la última lectura ganaba).
    const previo = filasPorVet.get(nv);
    if (previo) {
      previo.fila = fila;
      if (!previo.archivos.includes(currentFile)) {
        previo.archivos.push(currentFile);
      }
    } else {
      filasPorVet.set(nv, { fila, archivos: [currentFile] });
    }

    result.clientesResumenProcesados++;
  };

  // 4. Loop principal sobre archivos.
  //    Descarga + parseo en paralelo (pool de concurrencia); el procesamiento
  //    con la máquina de estados se hace después, en orden, para preservar la
  //    semántica original ("la última lectura de un cliente gana").
  const parseados = await descargarYParsear(creds, files);

  for (const item of parseados) {
    const f = item.f;
    if (item.error || !item.filas) {
      errores.push(`Procesando resumen ${f.name}: ${item.error || 'no se pudo leer'}`);
      await logEvent('procesarResumenes', `ERROR en ${f.name}: ${item.error || 'no se pudo leer'}`, 'error');
      continue;
    }
    try {
      const filas = item.filas;
      const currentFile = f.name;

      // Estado por archivo, igual que el original
      let estado = nuevoEstado();

      for (let i = 0; i < filas.length; i++) {
        const col = filas[i];
        if (!col || col.length === 0) continue;

        // Construyo rowStr igual que el original (join con ; y uppercase)
        const rowStr = col.map((c) => (c ?? '').toString()).join(';').toUpperCase();

        // Cambio de cliente
        if (rowStr.includes('CLIENTE:') && !rowStr.includes('TOTAL GENERAL')) {
          await cerrarClienteActual(estado, currentFile);
          // Mismo orden que el original: col[3] > col[2] > col[1]
          const raw = (col[3] || col[2] || col[1] || '').toString().toUpperCase();
          estado = nuevoEstado();
          estado.veteActual = raw
            .replace('CLIENTE:', '')
            .replace(/;/g, '')
            .trim();
          continue;
        }

        // "TOTAL GENERAL CLIENTE" o "TOTAL CLIENTE": guardamos el monto del archivo
        if (rowStr.includes('TOTAL GENERAL CLIENTE:') || rowStr.includes('TOTAL CLIENTE:')) {
          let montoTotal = limpiarMonto(col[8]);
          if (montoTotal === 0) montoTotal = limpiarMonto(col[7]);
          if (montoTotal === 0) montoTotal = limpiarMonto(col[9]);
          if (montoTotal > 0) estado.totalArchivoCliente = montoTotal;
          continue;
        }

        const txtCol1 = (col[1] || '').toString().toUpperCase();
        const txtCol2 = (col[2] || '').toString().toUpperCase();

        // Saldo anterior — se acumula como DI en aging >9 meses
        if (txtCol2.includes('SALDO ANTERIOR') || txtCol1.includes('SALDO ANTERIOR')) {
          const saldoAnterior = limpiarMonto(col[11]);
          if (saldoAnterior > 0) {
            estado.totalDI += saldoAnterior;
            estado.aging9 += saldoAnterior;
          }
          continue;
        }

        // Detectar tipo de comprobante (mismo patrón que el original: prefijo + espacio/guión)
        const esFC  = !!(txtCol1.match(/^FC[\s\-]/)  || txtCol2.match(/^FC[\s\-]/));
        const esDI  = !!(txtCol1.match(/^DI[\s\-]/)  || txtCol2.match(/^DI[\s\-]/));
        const esND  = !!(txtCol1.match(/^ND[\s\-]/)  || txtCol2.match(/^ND[\s\-]/));
        const esNC  = !!(txtCol1.match(/^NC[\s\-]/)  || txtCol2.match(/^NC[\s\-]/));
        const esREC = !!(txtCol1.match(/^REC[\s\-]/) || txtCol2.match(/^REC[\s\-]/));
        const esCI  = !!(txtCol1.match(/^CI[\s\-]/)  || txtCol2.match(/^CI[\s\-]/));

        if (esFC || esDI || esND) {
          let monto = limpiarMonto(col[8]);
          if (monto === 0) monto = limpiarMonto(col[7]);

          // Si la celda tiene contenido pero no se pudo leer un número,
          // se loguea el problema con monto sentinela -0.01 (idem original).
          const celdaOriginal = (col[8] || col[7] || '').toString().trim();
          if (monto === 0 && celdaOriginal !== '' && celdaOriginal !== '0') {
            monto = -0.01;
            await logEvent('procesarResumenes',
              `⚠️ No se pudo leer monto en fila ${i} del archivo ${currentFile} — contenido: '${celdaOriginal}'`,
              'warn'
            );
          }

          if (esFC) estado.totalFC += monto;
          if (esDI || esND) estado.totalDI += monto;

          const fechaStr = (col[1] || '').toString().trim();
          const tramo = calcularTramoAging(fechaStr, hoy);
          if      (tramo === 0) estado.aging0 += monto;
          else if (tramo === 1) estado.aging3 += monto;
          else if (tramo === 2) estado.aging6 += monto;
          else if (tramo === 3) estado.aging9 += monto;
        }
        else if (esNC || esREC || esCI) {
          let montoNC = limpiarMonto(col[9]);
          if (montoNC === 0) montoNC = limpiarMonto(col[8]);
          estado.totalNC += montoNC;
        }
      }

      // Cerrar último cliente del archivo (idem original)
      await cerrarClienteActual(estado, currentFile);
      estado = nuevoEstado();

      // Registrar archivo procesado
      await db.execute(
        `INSERT OR REPLACE INTO archivos_procesados
         (drive_file_id, nombre, tipo, tamano, fecha_archivo, contenido_hash, procesado_at)
         VALUES (?, ?, 'resumen', ?, ?, ?, ?)`,
        [f.id, f.name, parseInt(f.size || '0'), f.modifiedTime || null, null, Date.now()]
      );
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      errores.push(`Procesando resumen ${f.name}: ${msg}`);
      await logEvent('procesarResumenes', `ERROR en ${f.name}: ${msg}`, 'error');
    }
  }

  // 5. Detección de duplicados de resumen (mismo cliente en > 1 archivo)
  await db.execute("DELETE FROM duplicados WHERE tipo = 'resumen'");
  for (const [norm, info] of filasPorVet.entries()) {
    if (info.archivos.length > 1) {
      await db.execute(
        `INSERT INTO duplicados (tipo, nombre_norm, descripcion, detalles, detectado_at)
         VALUES (?, ?, ?, ?, ?)`,
        [
          'resumen',
          norm,
          `${info.fila.veterinario} aparece en ${info.archivos.length} resúmenes`,
          info.archivos.join(' · '),
          Date.now(),
        ]
      );
      result.duplicadosDetectados++;
    }
  }

  // 6. Volcar las filas calculadas a la tabla `resumen` de SQLite.
  //    Hay que mergear con lo que ya está (pagado viene de procesarCobranzas).
  //    Si un vet apareció en ambos lados, queremos:
  //    - deuda_total, facturado, sin_factura, aging_*  → del parser de resúmenes
  //    - pagado                                        → ya cargado por cobranzas
  //    - diferencia                                    → deuda_total - pagado
  await aplicarResumenesACalculados(filasPorVet, mapaMaestro);

  // 7. Recalcular FALTANTES (vets del maestro sin datos de resumen). Se hace
  //    desde lo persistido en `resumen`, así el mismo cálculo sirve también
  //    cuando la sync no baja archivos nuevos (atajo "sin cambios").
  await recomputarFaltantes();
}

/**
 * Toma las filas calculadas por el parser y las escribe en la tabla `resumen`.
 * Hace UPSERT preservando el `pagado` que ya cargó procesarCobranzas.
 */
async function aplicarResumenesACalculados(
  filasPorVet: Map<string, { fila: FilaResumen; archivos: string[] }>,
  mapaMaestro: Map<string, { vetId: number; viajante: string; moroso: boolean }>,
): Promise<void> {
  const db = getDb();

  const huerfanos: Array<{ nombre: string; deuda: number }> = [];

  for (const [norm, info] of filasPorVet.entries()) {
    const m = mapaMaestro.get(norm);
    if (!m) {
      // Vet de resumen que NO está en el maestro: lo coleccionamos para loguear
      // todos juntos al final (en lugar de un log por cada uno).
      huerfanos.push({
        nombre: info.fila.veterinario,
        deuda: info.fila.totalGeneral,
      });
      continue;
    }
    const f = info.fila;
    await db.execute(
      `INSERT OR REPLACE INTO resumen
        (veterinario_id, deuda_total, facturado, sin_factura, pagado, diferencia,
         aging_al_dia, aging_m3, aging_m6, aging_m9, last_sync_at)
       VALUES (
         ?,
         ?, ?, ?,
         COALESCE((SELECT pagado FROM resumen WHERE veterinario_id = ?), 0),
         ? - COALESCE((SELECT pagado FROM resumen WHERE veterinario_id = ?), 0),
         ?, ?, ?, ?,
         ?
       )`,
      [
        m.vetId,
        f.totalGeneral, f.netFacturado, f.netSinFactura,
        m.vetId,
        f.totalGeneral, m.vetId,
        f.aging0, f.aging3, f.aging6, f.aging9,
        Date.now(),
      ]
    );
  }

  // Resumen único de clientes huérfanos (sin viajante asignado).
  // Mostramos los primeros 5 nombres para que se sepa cuáles son, sin inundar.
  if (huerfanos.length > 0) {
    const top = huerfanos.slice(0, 5).map((h) => h.nombre).join(', ');
    const sufijo = huerfanos.length > 5 ? `, +${huerfanos.length - 5} más` : '';
    await logEvent('procesarResumenes',
      `${huerfanos.length} cliente${huerfanos.length === 1 ? '' : 's'} con resumen pero sin viajante asignado: ${top}${sufijo}`,
      'warn'
    );
  }
}

/* ═══════════════════════════════════════════════════════════════════
   FACTURADO POR PERÍODO (filtro de fechas, on-demand)
   ─────────────────────────────────────────────────────────────────
   Lee TODOS los resúmenes de cuenta de Drive y suma los movimientos
   (FC + DI + ND − NC) cuya FECHA real cae en el rango [desde, hasta],
   agrupando por veterinario. Sirve para capturar "lo facturado del mes"
   sin importar el aging (las facturas son mensuales y el resumen trae
   todos los movimientos del mes). REC/CI (pagos) NO cuentan.
   ═══════════════════════════════════════════════════════════════════ */

export interface FacturadoVetRow {
  veterinarioId: number;
  nombre: string;
  localidad: string | null;
  viajante: string | null;
  facturado: number;
}

export interface FacturadoPeriodoResult {
  ok: boolean;
  total: number;
  porVet: FacturadoVetRow[];
  sinMaestro: number;     // facturado de vets que no están en el maestro
  archivos: number;
  errores: string[];
}

export async function procesarFacturadoPeriodo(desde: string, hasta: string): Promise<FacturadoPeriodoResult> {
  const errores: string[] = [];
  const result: FacturadoPeriodoResult = { ok: false, total: 0, porVet: [], sinMaestro: 0, archivos: 0, errores };

  const dDesde = parsearFechaArg(desde);
  const dHasta = parsearFechaArg(hasta);
  if (!dDesde || !dHasta) { errores.push('Fechas inválidas.'); return result; }
  const tDesde = dDesde.getTime();
  const tHasta = dHasta.getTime() + (24 * 60 * 60 * 1000 - 1); // incluir todo el día "hasta"

  const creds = await getDriveCredentialsJson();
  if (!creds) { errores.push('No hay credenciales de Drive configuradas.'); return result; }
  const cfg = useConfig.getState();
  if (!cfg.driveFolderResumenes) { errores.push('Falta la carpeta de resúmenes en Configuración.'); return result; }

  const files = await listFolder(creds, cfg.driveFolderResumenes).catch((e) => {
    errores.push(`Listando resúmenes: ${e.message || e}`);
    return [] as DriveFile[];
  });
  result.archivos = files.length;
  if (files.length === 0) { if (errores.length === 0) errores.push('No hay resúmenes en Drive.'); return result; }

  const parseados = await descargarYParsear(creds, files);

  const porVetNorm = new Map<string, { nombre: string; monto: number }>();
  for (const item of parseados) {
    if (item.error || !item.filas) {
      errores.push(`Procesando ${item.f.name}: ${item.error || 'no se pudo leer'}`);
      continue;
    }
    let veteActual = '';
    for (const col of item.filas) {
      if (!col || col.length === 0) continue;
      const rowStr = col.map((c) => (c ?? '').toString()).join(';').toUpperCase();
      if (rowStr.includes('CLIENTE:') && !rowStr.includes('TOTAL GENERAL')) {
        const raw = (col[3] || col[2] || col[1] || '').toString().toUpperCase();
        veteActual = raw.replace('CLIENTE:', '').replace(/;/g, '').trim();
        continue;
      }
      const txtCol1 = (col[1] || '').toString().toUpperCase();
      const txtCol2 = (col[2] || '').toString().toUpperCase();
      const esFC = !!(txtCol1.match(/^FC[\s\-]/) || txtCol2.match(/^FC[\s\-]/));
      const esDI = !!(txtCol1.match(/^DI[\s\-]/) || txtCol2.match(/^DI[\s\-]/));
      const esND = !!(txtCol1.match(/^ND[\s\-]/) || txtCol2.match(/^ND[\s\-]/));
      const esNC = !!(txtCol1.match(/^NC[\s\-]/) || txtCol2.match(/^NC[\s\-]/));
      if (!esFC && !esDI && !esND && !esNC) continue;

      const fecha = parsearFechaArg((col[1] || '').toString().trim());
      if (!fecha) continue;
      const t = fecha.getTime();
      if (t < tDesde || t > tHasta) continue;
      if (!veteActual) continue;

      let monto = 0;
      if (esFC || esDI || esND) {
        monto = limpiarMonto(col[8]);
        if (monto === 0) monto = limpiarMonto(col[7]);
      } else if (esNC) {
        let nc = limpiarMonto(col[9]);
        if (nc === 0) nc = limpiarMonto(col[8]);
        monto = -nc; // las notas de crédito restan
      }
      if (monto === 0) continue;

      const nv = normalizarNombre(veteActual);
      const cur = porVetNorm.get(nv) || { nombre: veteActual, monto: 0 };
      cur.monto += monto;
      porVetNorm.set(nv, cur);
    }
  }

  // Resolver contra el maestro (para id, localidad y viajante).
  const maestro = await getDb().select<{ id: number; nombre: string; nombre_norm: string; localidad: string | null; viajante: string | null }>(`
    SELECT v.id, v.nombre, v.nombre_norm, v.localidad, j.nombre AS viajante
    FROM veterinarios v
    LEFT JOIN viajantes j ON v.viajante_id = j.id
  `);
  const byNorm = new Map(maestro.map((m) => [m.nombre_norm, m]));
  for (const [nv, info] of porVetNorm) {
    if (info.monto <= 0) continue;
    const m = byNorm.get(nv);
    if (!m) { result.sinMaestro += info.monto; continue; }
    result.porVet.push({
      veterinarioId: m.id, nombre: m.nombre, localidad: m.localidad, viajante: m.viajante,
      facturado: Math.round(info.monto * 100) / 100,
    });
  }
  result.porVet.sort((a, b) => b.facturado - a.facturado);
  result.total = result.porVet.reduce((s, r) => s + r.facturado, 0) + result.sinMaestro;
  result.ok = errores.length === 0;
  return result;
}
