/**
 * Seeder: corre una vez al iniciar la app.
 *
 * Responsabilidades:
 *   1. Si la DB está vacía (es la primera vez que abren la app), cargar:
 *      - Los 6 viajantes reales (Guido, Mario, Ricardo, Las Flores, Facundo, Derivantes).
 *      - Los 246 veterinarios del Excel original con su saldo inicial.
 *      - El resumen consolidado.
 *      - Los desconocidos detectados.
 *      - Los faltantes.
 *   2. Si hay datos viejos en localStorage (de la versión anterior sin DB),
 *      migrarlos: configuración del usuario y snapshots del historial.
 *   3. Marcar `seed_version` en la tabla `config` para no volver a ejecutar.
 */

import { getDb } from './db';
import { normalizarNombre } from './normalizar';
import { MOCK_MAESTRO } from '../store/data';
import { MOCK_LOCALIDADES } from '../store/localidades';

// v2: agrega las localidades (cruzadas del Excel TABLA_VETERINARIOS) al maestro.
const SEED_VERSION = 2;

export const runSeederIfNeeded = async (): Promise<{ seeded: boolean; migrated: boolean }> => {
  const db = getDb();

  // ¿Ya corrió el seeder?
  const existing = await db.select<{ value: string }>(
    "SELECT value FROM config WHERE key = ?",
    ['seed_version']
  );
  const currentVersion = existing.length > 0 ? parseInt(JSON.parse(existing[0].value)) : 0;

  let seeded = false;
  let migrated = false;

  // v1: carga inicial del maestro (sólo en bases nuevas).
  if (currentVersion < 1) {
    await seedInitialData(db);
    seeded = true;
  }

  // v2: rellena las localidades en bases que ya tenían el maestro cargado sin
  // localidad (no pisa las que el usuario ya completó a mano).
  if (currentVersion < 2) {
    await aplicarLocalidades(db);
  }

  if (currentVersion < SEED_VERSION) {
    // Marcar la versión de seed (REPLACE por si quedó un valor anterior)
    await db.execute(
      "INSERT OR REPLACE INTO config (key, value, updated_at) VALUES (?, ?, ?)",
      ['seed_version', JSON.stringify(SEED_VERSION), Date.now()]
    );
  }

  // Migración desde localStorage (independiente del seed)
  const alreadyMigrated = await db.select<{ value: string }>(
    "SELECT value FROM config WHERE key = ?",
    ['migrated_from_localStorage']
  );

  if (alreadyMigrated.length === 0) {
    migrated = await migrateFromLocalStorage(db);
    await db.execute(
      "INSERT OR REPLACE INTO config (key, value, updated_at) VALUES (?, ?, ?)",
      ['migrated_from_localStorage', JSON.stringify(true), Date.now()]
    );
  }

  return { seeded, migrated };
};

/* ───── 1. Datos iniciales del Excel ───── */

async function seedInitialData(db: ReturnType<typeof getDb>) {
  // Viajantes únicos extraídos del maestro
  const viajantesUnicos = Array.from(
    new Set(MOCK_MAESTRO.map((v) => v.viajante).filter((v) => v && v !== 'DESCONOCIDO'))
  ).sort();

  // INSERT OR IGNORE: si ya existe (UNIQUE constraint), no rompe.
  // Necesario porque si el seeder se cortó a la mitad antes, las filas ya están
  // pero `seed_version` no se grabó, y volvemos a entrar acá.
  const viajanteIds = new Map<string, number>();
  for (const nombre of viajantesUnicos) {
    await db.execute(
      "INSERT OR IGNORE INTO viajantes (nombre, activo, created_at) VALUES (?, ?, ?)",
      [nombre, 1, Date.now()]
    );
    // Buscar el id (lo necesitamos para los FK incluso si la fila ya existía)
    const found = await db.select<{ id: number }>(
      "SELECT id FROM viajantes WHERE nombre = ?",
      [nombre]
    );
    if (found.length > 0) viajanteIds.set(nombre, found[0].id);
  }

  // Veterinarios (los 246 del maestro)
  const vetIds = new Map<string, number>();
  for (const v of MOCK_MAESTRO) {
    const norm = normalizarNombre(v.nombre);
    const viajanteId = viajanteIds.get(v.viajante) || null;
    const localidad = MOCK_LOCALIDADES[norm] || null;
    await db.execute(
      `INSERT OR IGNORE INTO veterinarios (nombre, nombre_norm, viajante_id, localidad, saldo_inicial, moroso, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        v.nombre, norm, viajanteId, localidad, v.saldoInicial,
        v.estado === 'INACTIVO' ? 1 : 0,
        Date.now(), Date.now(),
      ]
    );
    const found = await db.select<{ id: number }>(
      "SELECT id FROM veterinarios WHERE nombre_norm = ?",
      [norm]
    );
    if (found.length > 0) vetIds.set(norm, found[0].id);
  }

  // NO sembramos `resumen` (comprobantes/deuda/pagos) ni `faltantes` ni
  // `desconocidos`: la data de fábrica trae SOLO el maestro de veterinarios
  // (con su marca de moroso) y los viajantes. Todos los números de
  // comprobantes y pagos arrancan en 0 y se llenan al sincronizar con Drive.
  // `vetIds` queda disponible por si en el futuro se quiere sembrar algo más.
  void vetIds;

  // Log inicial
  await db.execute(
    "INSERT INTO logs (fecha, funcion, mensaje, nivel) VALUES (?, ?, ?, ?)",
    [Date.now(), 'seedInitialData', `Seed inicial aplicado · ${viajantesUnicos.length} viajantes · ${MOCK_MAESTRO.length} veterinarios`, 'info']
  );
}

/* ───── 1b. Localidades (cruce del Excel) ───── */

/**
 * Rellena `localidad` en los veterinarios que todavía no la tienen, usando el
 * mapa `MOCK_LOCALIDADES` (nombre_norm → localidad), cruzado del Excel
 * TABLA_VETERINARIOS. NO pisa las que el usuario ya cargó a mano. Corre una
 * vez al pasar a seed_version 2; las instalaciones nuevas ya las traen del
 * seed inicial.
 */
async function aplicarLocalidades(db: ReturnType<typeof getDb>) {
  let aplicadas = 0;
  for (const [norm, loc] of Object.entries(MOCK_LOCALIDADES)) {
    const r = await db.execute(
      "UPDATE veterinarios SET localidad = ? WHERE nombre_norm = ? AND (localidad IS NULL OR TRIM(localidad) = '')",
      [loc, norm]
    );
    aplicadas += r.rowsAffected || 0;
  }
  await db.execute(
    "INSERT INTO logs (fecha, funcion, mensaje, nivel) VALUES (?, ?, ?, ?)",
    [Date.now(), 'aplicarLocalidades', `Localidades aplicadas a ${aplicadas} veterinarios (cruce del Excel)`, 'info']
  );
}

/* ───── 2. Migración desde localStorage ───── */

async function migrateFromLocalStorage(db: ReturnType<typeof getDb>): Promise<boolean> {
  let migrated = false;

  // Configuración
  try {
    const raw = localStorage.getItem('vetcobranzas-config');
    if (raw) {
      const data = JSON.parse(raw);
      const state = data?.state;
      if (state) {
        const fields = [
          'labName', 'userName', 'theme', 'compact', 'notifications',
          'driveFolderResumenes', 'driveFolderCobranzas',
          'driveAccountEmail', 'driveConnected', 'morosos',
        ];
        for (const f of fields) {
          if (state[f] !== undefined) {
            await db.execute(
              "INSERT OR REPLACE INTO config (key, value, updated_at) VALUES (?, ?, ?)",
              [f, JSON.stringify(state[f]), Date.now()]
            );
          }
        }
        migrated = true;
      }
    }
  } catch (e) {
    console.warn('No se pudo migrar config desde localStorage:', e);
  }

  // Historial
  try {
    const raw = localStorage.getItem('vetcobranzas-historial');
    if (raw) {
      const data = JSON.parse(raw);
      const snapshots = data?.state?.snapshots;
      if (Array.isArray(snapshots) && snapshots.length > 0) {
        for (const s of snapshots) {
          await db.execute(
            `INSERT INTO snapshots
             (year, month, deuda_total, total_pagado, saldo_pendiente, efectividad, nota, saved_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              s.year, s.month, s.deudaTotal, s.totalPagado,
              s.saldoPendiente, s.efectividad, s.note || null,
              s.savedAt ? new Date(s.savedAt).getTime() : Date.now(),
            ]
          );
        }
        migrated = true;
      }
    }
  } catch (e) {
    console.warn('No se pudo migrar historial desde localStorage:', e);
  }

  if (migrated) {
    await db.execute(
      "INSERT INTO logs (fecha, funcion, mensaje, nivel) VALUES (?, ?, ?, ?)",
      [Date.now(), 'migrateFromLocalStorage', 'Datos migrados desde localStorage a SQLite', 'info']
    );
  }

  return migrated;
}
