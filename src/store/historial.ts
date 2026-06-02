import { create } from 'zustand';
import {
  getAllSnapshots, saveSnapshot as repoSave,
  deleteSnapshot as repoDelete, SnapshotRow,
  saveLocalidadSnapshot, deleteLocalidadSnapshot,
  archivarPagosManuales,
} from '../lib/repository';

export interface Snapshot {
  year: number;
  month: number;
  deudaTotal: number;
  totalPagado: number;
  saldoPendiente: number;
  efectividad: number;
  savedAt: string;
  note?: string;
}

interface HistorialState {
  snapshots: Snapshot[];
  _loaded: boolean;
  loadFromDb: () => Promise<void>;
  saveSnapshot: (s: Omit<Snapshot, 'savedAt'>) => Promise<void>;
  removeSnapshot: (year: number, month: number) => Promise<void>;
  clearAll: () => Promise<void>;
}

const fromRow = (r: SnapshotRow): Snapshot => ({
  year: r.year,
  month: r.month,
  deudaTotal: r.deuda_total,
  totalPagado: r.total_pagado,
  saldoPendiente: r.saldo_pendiente,
  efectividad: r.efectividad,
  savedAt: new Date(r.saved_at).toISOString(),
  note: r.nota || undefined,
});

export const useHistorial = create<HistorialState>()((set, get) => ({
  snapshots: [],
  _loaded: false,

  loadFromDb: async () => {
    try {
      const rows = await getAllSnapshots();
      set({ snapshots: rows.map(fromRow), _loaded: true });
    } catch (e) {
      console.warn('No se pudo cargar snapshots:', e);
      set({ _loaded: true });
    }
  },

  saveSnapshot: async (s) => {
    await repoSave({
      year: s.year, month: s.month,
      deudaTotal: s.deudaTotal, totalPagado: s.totalPagado,
      saldoPendiente: s.saldoPendiente, efectividad: s.efectividad,
      nota: s.note,
    });
    // Capturamos también el desglose por localidad de este mes, para la
    // tendencia del dashboard. Best-effort: si falla, el snapshot global igual
    // queda guardado.
    try {
      await saveLocalidadSnapshot(s.year, s.month);
    } catch (e) {
      console.warn('No se pudo guardar el snapshot por localidad:', e);
    }
    // Cierre de mes: archivamos los pagos manuales activos para que no se
    // arrastren al mes siguiente (ya quedaron capturados en este snapshot).
    try {
      await archivarPagosManuales();
    } catch (e) {
      console.warn('No se pudieron archivar los pagos manuales:', e);
    }
    const rows = await getAllSnapshots();
    set({ snapshots: rows.map(fromRow) });
  },

  removeSnapshot: async (year, month) => {
    await repoDelete(year, month);
    await deleteLocalidadSnapshot(year, month).catch(() => {});
    set((state) => ({
      snapshots: state.snapshots.filter((x) => !(x.year === year && x.month === month)),
    }));
  },

  clearAll: async () => {
    const snaps = get().snapshots;
    await Promise.all(snaps.map((s) => repoDelete(s.year, s.month)));
    set({ snapshots: [] });
  },
}));

/* ───── Helpers de consulta (puros, no tocan DB) ───── */

export const getSnapshot = (snaps: Snapshot[], year: number, month: number) =>
  snaps.find((s) => s.year === year && s.month === month);

export const getYearsAvailable = (snaps: Snapshot[]) => {
  const set = new Set(snaps.map((s) => s.year));
  const now = new Date();
  set.add(now.getFullYear());
  return [...set].sort((a, b) => b - a);
};

export const variacion = (actual: number, previo: number) => {
  if (!previo || previo === 0) return null;
  return ((actual - previo) / previo) * 100;
};

export const MES_NOMBRES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
export const MES_CORTOS = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];
