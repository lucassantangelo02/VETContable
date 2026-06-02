/**
 * Capa de acceso a la base de datos.
 *
 * Hay dos modos de operación:
 *
 * 1. **En Tauri**: usa SQLite real vía `@tauri-apps/plugin-sql`. La DB vive en
 *    `%APPDATA%\com.dorronsoro.vetcobranzas\vetcobranzas.db` (Windows).
 *    El schema se crea automáticamente la primera vez vía migraciones de Rust.
 *
 * 2. **En navegador (npm run dev)**: usa un mock in-memory que simula las queries
 *    básicas. Sirve para desarrollar UI sin tener que correr Tauri. Los datos
 *    se pierden al recargar.
 *
 * El detalle importante: el frontend NO sabe en cuál modo está. Siempre llama
 * `getDb().select(...)` o `getDb().execute(...)` y la capa lo resuelve.
 */

// Detección simple de Tauri. La API global `__TAURI_INTERNALS__` la inyecta
// el runtime de Tauri al cargar la página. En navegador no existe.
export const isTauri = (): boolean => {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
};

export interface QueryResult {
  rowsAffected: number;
  lastInsertId?: number;
}

export interface DbAdapter {
  /** Ejecuta una sentencia que NO devuelve filas (INSERT, UPDATE, DELETE, etc). */
  execute(query: string, params?: unknown[]): Promise<QueryResult>;
  /** Ejecuta una sentencia SELECT y devuelve las filas. */
  select<T = unknown>(query: string, params?: unknown[]): Promise<T[]>;
}

/* ─────────────────────────────────────────────────────────────────────
   Adapter Tauri — usa el plugin oficial de SQLite
   ─────────────────────────────────────────────────────────────────────  */

class TauriAdapter implements DbAdapter {
  private dbPromise: Promise<unknown> | null = null;

  private async db() {
    if (!this.dbPromise) {
      this.dbPromise = import('@tauri-apps/plugin-sql').then((m) =>
        m.default.load('sqlite:vetcobranzas.db')
      );
    }
    return this.dbPromise;
  }

  async execute(query: string, params: unknown[] = []): Promise<QueryResult> {
    const db = (await this.db()) as { execute: (q: string, p?: unknown[]) => Promise<QueryResult> };
    return db.execute(query, params);
  }

  async select<T = unknown>(query: string, params: unknown[] = []): Promise<T[]> {
    const db = (await this.db()) as { select: <U>(q: string, p?: unknown[]) => Promise<U[]> };
    return db.select<T>(query, params);
  }
}

/* ─────────────────────────────────────────────────────────────────────
   Adapter Mock (in-memory) — para desarrollo en navegador
   ─────────────────────────────────────────────────────────────────────  */

class MemoryAdapter implements DbAdapter {
  // Mapas tabla → filas
  private tables = new Map<string, Record<string, unknown>[]>();
  private counters = new Map<string, number>();

  private nextId(table: string): number {
    const c = (this.counters.get(table) || 0) + 1;
    this.counters.set(table, c);
    return c;
  }

  private rows(table: string): Record<string, unknown>[] {
    if (!this.tables.has(table)) this.tables.set(table, []);
    return this.tables.get(table)!;
  }

  async execute(query: string, params: unknown[] = []): Promise<QueryResult> {
    const q = query.trim().toUpperCase();

    // INSERT INTO <table> (...) VALUES (...)
    if (q.startsWith('INSERT INTO')) {
      const m = /INSERT INTO\s+(\w+)\s*\(([^)]+)\)/i.exec(query);
      if (!m) return { rowsAffected: 0 };
      const table = m[1].toLowerCase();
      const cols = m[2].split(',').map((c) => c.trim());
      const row: Record<string, unknown> = {};
      cols.forEach((col, i) => { row[col] = params[i]; });
      // Asignar id auto si no vino
      if (!row.id) row.id = this.nextId(table);
      // Manejo de UNIQUE en algunas tablas (best-effort)
      const existing = this.rows(table);
      // upsert para snapshots (por year+month) y desconocidos (por nombre_norm)
      if (table === 'snapshots' && row.year && row.month) {
        const idx = existing.findIndex((r) => r.year === row.year && r.month === row.month);
        if (idx >= 0) existing[idx] = { ...existing[idx], ...row };
        else existing.push(row);
      } else if (table === 'config' && row.key) {
        const idx = existing.findIndex((r) => r.key === row.key);
        if (idx >= 0) existing[idx] = { ...existing[idx], ...row };
        else existing.push(row);
      } else {
        existing.push(row);
      }
      return { rowsAffected: 1, lastInsertId: row.id as number };
    }

    if (q.startsWith('UPDATE')) {
      // Implementación mínima: UPDATE table SET col = ?, col = ? WHERE col = ?
      const m = /UPDATE\s+(\w+)\s+SET\s+(.+?)\s+WHERE\s+(.+)/i.exec(query);
      if (!m) return { rowsAffected: 0 };
      const table = m[1].toLowerCase();
      const sets = m[2].split(',').map((s) => s.trim().split('=')[0].trim());
      const whereCol = m[3].split('=')[0].trim();
      const whereVal = params[params.length - 1];
      const setVals = params.slice(0, sets.length);
      const r = this.rows(table);
      let affected = 0;
      r.forEach((row) => {
        if (row[whereCol] === whereVal) {
          sets.forEach((col, i) => { row[col] = setVals[i]; });
          affected++;
        }
      });
      return { rowsAffected: affected };
    }

    if (q.startsWith('DELETE FROM')) {
      const m = /DELETE FROM\s+(\w+)(?:\s+WHERE\s+(.+))?/i.exec(query);
      if (!m) return { rowsAffected: 0 };
      const table = m[1].toLowerCase();
      if (!m[2]) {
        const before = this.rows(table).length;
        this.tables.set(table, []);
        return { rowsAffected: before };
      }
      // WHERE col = ? AND col = ?
      const conditions = m[2].split(/\s+AND\s+/i).map((c) => c.split('=')[0].trim());
      const r = this.rows(table);
      const before = r.length;
      this.tables.set(
        table,
        r.filter((row) => !conditions.every((col, i) => row[col] === params[i]))
      );
      return { rowsAffected: before - this.rows(table).length };
    }

    // CREATE TABLE / CREATE INDEX → no-op (schema es de Rust)
    return { rowsAffected: 0 };
  }

  async select<T = unknown>(query: string, params: unknown[] = []): Promise<T[]> {
    // SELECT ... FROM <table> [WHERE ...] [ORDER BY ...] [LIMIT n]
    const m = /FROM\s+(\w+)/i.exec(query);
    if (!m) return [];
    const table = m[1].toLowerCase();
    let rows = [...this.rows(table)];

    // WHERE básico: col = ? AND col = ?
    const wMatch = /WHERE\s+(.+?)(?:\s+ORDER BY|\s+LIMIT|$)/i.exec(query);
    if (wMatch) {
      const conditions = wMatch[1].split(/\s+AND\s+/i);
      conditions.forEach((cond, i) => {
        const colMatch = /(\w+)\s*=\s*\?/.exec(cond);
        if (colMatch) {
          const col = colMatch[1];
          const val = params[i];
          rows = rows.filter((r) => r[col] === val);
        }
      });
    }

    // ORDER BY
    const oMatch = /ORDER BY\s+(\w+)(\s+DESC)?/i.exec(query);
    if (oMatch) {
      const col = oMatch[1];
      const desc = !!oMatch[2];
      rows.sort((a, b) => {
        const va = a[col] as number | string;
        const vb = b[col] as number | string;
        if (va === vb) return 0;
        return desc ? (va < vb ? 1 : -1) : (va < vb ? -1 : 1);
      });
    }

    // LIMIT
    const lMatch = /LIMIT\s+(\d+)/i.exec(query);
    if (lMatch) rows = rows.slice(0, parseInt(lMatch[1]));

    return rows as T[];
  }
}

/* ─────────────────────────────────────────────────────────────────────
   Selección automática del adapter
   ─────────────────────────────────────────────────────────────────────  */

let adapter: DbAdapter | null = null;

export const getDb = (): DbAdapter => {
  if (!adapter) {
    adapter = isTauri() ? new TauriAdapter() : new MemoryAdapter();
  }
  return adapter;
};

/** Sólo para tests / debug. */
export const resetDb = () => { adapter = null; };
