/**
 * Lectura de los análisis de SistemaVET (VETAnalisis).
 *
 * SistemaVET guarda su data en un SQLite propio. El backend la copia a
 * `va_analisis.db` (al lado de la base de VETContable) para no tocar la
 * original; acá la leemos como una segunda base con el plugin de SQL y
 * sacamos agregados (cantidad de análisis por mes / localidad / viajante /
 * veterinario). Eso da el VOLUMEN real de trabajo, a prueba de inflación.
 */

import { isTauri } from './db';

export interface AnalisisCacheInfo {
  found: boolean;
  srcPath: string;
}

/** Fila agregada: cantidad de análisis por mes y por una dimensión. */
export interface AnalisisMesRow {
  mes: string;         // 'YYYY-MM'
  clave: string;       // localidad / viajante / veterinario (según la consulta)
  cantidad: number;    // suma de CANTIDAD
}

export interface AnalisisTotalMes {
  mes: string;
  cantidad: number;
  registros: number;
}

/**
 * Copia la base de SistemaVET a nuestro directorio (refresca la caché).
 * Devuelve found=false si SistemaVET no está instalado en esta PC.
 */
export async function refreshAnalisisCache(): Promise<AnalisisCacheInfo> {
  if (!isTauri()) return { found: false, srcPath: '' };
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<AnalisisCacheInfo>('cache_analisis_db', { srcPath: null });
  } catch (e) {
    console.warn('No se pudo cachear la base de SistemaVET:', e);
    return { found: false, srcPath: '' };
  }
}

interface VaDb { select: <T = unknown>(q: string, p?: unknown[]) => Promise<T[]> }

let vaDbPromise: Promise<VaDb> | null = null;
async function loadVaDb(): Promise<VaDb> {
  if (!vaDbPromise) {
    vaDbPromise = import('@tauri-apps/plugin-sql').then((m) => m.default.load('sqlite:va_analisis.db') as Promise<VaDb>);
  }
  return vaDbPromise;
}

/** Fila: cantidad de análisis por (dimensión, año, mes). */
export interface AnalisisDimMes {
  clave: string;   // localidad / viajante / veterinario
  anio: number;
  mes: number;     // 1..12
  cantidad: number;
}

export type Dimension = 'localidad' | 'viajante' | 'veterinario';

/**
 * Cantidad de análisis agrupada por una dimensión (localidad/viajante/
 * veterinario), año y mes. Con esto se calculan las tendencias (año contra año)
 * del lado del frontend.
 */
export async function getAnalisisPorDimensionMes(dim: Dimension): Promise<AnalisisDimMes[]> {
  if (!isTauri()) return [];
  const col = dim === 'localidad' ? 'LOCALIDAD' : dim === 'viajante' ? 'VIAJANTE' : 'VETERINARIO';
  try {
    const db = await loadVaDb();
    return await db.select<AnalisisDimMes>(`
      SELECT COALESCE(NULLIF(TRIM(${col}), ''), '(sin dato)') AS clave,
             CAST(substr(FECHA, 1, 4) AS INTEGER) AS anio,
             CAST(substr(FECHA, 6, 2) AS INTEGER) AS mes,
             COALESCE(SUM(CAST(CANTIDAD AS INTEGER)), 0) AS cantidad
      FROM base
      WHERE FECHA IS NOT NULL AND length(FECHA) >= 7
      GROUP BY clave, anio, mes
    `);
  } catch (e) {
    console.warn('No se pudo leer análisis por dimensión:', e);
    return [];
  }
}

/** Total de análisis por mes (para validar la lectura y ver el volumen global). */
export async function getAnalisisTotalPorMes(): Promise<AnalisisTotalMes[]> {
  if (!isTauri()) return [];
  try {
    const db = await loadVaDb();
    return await db.select<AnalisisTotalMes>(`
      SELECT substr(FECHA, 1, 7) AS mes,
             COALESCE(SUM(CAST(CANTIDAD AS INTEGER)), 0) AS cantidad,
             COUNT(*) AS registros
      FROM base
      WHERE FECHA IS NOT NULL AND length(FECHA) >= 7
      GROUP BY mes
      ORDER BY mes
    `);
  } catch (e) {
    // Base no copiada (SistemaVET ausente) u otro problema: sin datos, sin romper.
    console.warn('No se pudieron leer los análisis de SistemaVET:', e);
    return [];
  }
}
