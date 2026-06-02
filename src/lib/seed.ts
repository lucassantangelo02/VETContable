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
import {
  MOCK_MAESTRO,
  MOCK_VETERINARIOS,
  MOCK_FALTANTES,
} from '../store/data';

const SEED_VERSION = 1;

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

  if (currentVersion < SEED_VERSION) {
    await seedInitialData(db);
    seeded = true;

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
    await db.execute(
      `INSERT OR IGNORE INTO veterinarios (nombre, nombre_norm, viajante_id, saldo_inicial, moroso, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        v.nombre, norm, viajanteId, v.saldoInicial,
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

  // Resumen consolidado (la fuente de verdad de los KPIs)
  // PRIMARY KEY simple = veterinario_id, así que INSERT OR REPLACE para
  // sobrescribir si ya existía un seed parcial.
  for (const v of MOCK_VETERINARIOS) {
    const norm = normalizarNombre(v.nombre);
    const vetId = vetIds.get(norm);
    if (!vetId) continue;
    await db.execute(
      `INSERT OR REPLACE INTO resumen
       (veterinario_id, deuda_total, facturado, sin_factura, pagado, diferencia,
        aging_al_dia, aging_m3, aging_m6, aging_m9, last_sync_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        vetId, v.deudaTotal, v.facturado, v.sinFactura, v.pagado, v.diferencia,
        v.alDia, v.m3, v.m6, v.m9, Date.now(),
      ]
    );
  }

  // (Ya no insertamos desconocidos como mock — la sync con Drive los va a poblar
  // de los archivos reales de cobranzas.)

  // Faltantes (PK simple = veterinario_id)
  for (const f of MOCK_FALTANTES) {
    const norm = normalizarNombre(f.nombre);
    const vetId = vetIds.get(norm);
    if (!vetId) continue;
    await db.execute(
      "INSERT OR REPLACE INTO faltantes (veterinario_id, last_sync_at) VALUES (?, ?)",
      [vetId, Date.now()]
    );
  }

  // Log inicial
  await db.execute(
    "INSERT INTO logs (fecha, funcion, mensaje, nivel) VALUES (?, ?, ?, ?)",
    [Date.now(), 'seedInitialData', `Seed inicial aplicado · ${viajantesUnicos.length} viajantes · ${MOCK_MAESTRO.length} veterinarios`, 'info']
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
