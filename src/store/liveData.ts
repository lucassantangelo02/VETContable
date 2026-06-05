/**
 * Store que mantiene en memoria los datos "vivos" leídos de SQLite.
 * Las pantallas consumen este store en lugar de los mocks.
 * Se carga en el boot y se refresca después de cada sync exitosa.
 */

import { create } from 'zustand';
import {
  getDesconocidos, DesconocidoRow,
  getKpis, KpiSummary,
  getAllVeterinarios, VetRow,
  getAllViajantes, ViajanteRow,
  getTotalesPorViajante, TotalesViajanteRow,
  getTotalesPorLocalidad, TotalesLocalidadRow,
  getLocalidadSnapshots, LocalidadSnapshotRow,
  getFaltantes, FaltanteRow,
  getDiscrepancias, DiscrepanciaRow,
  getAgingTotal,
  getDuplicados, DuplicadoRow,
  getVetIdsConPagoManual,
} from '../lib/repository';
import { AnalisisTotalMes } from '../lib/analisis';

interface AgingTotal {
  alDia: number;
  m3: number;
  m6: number;
  m9: number;
}

interface LiveDataState {
  kpis: KpiSummary;
  veterinarios: VetRow[];
  viajantes: ViajanteRow[];
  desconocidos: DesconocidoRow[];
  totalesViajante: TotalesViajanteRow[];
  totalesLocalidad: TotalesLocalidadRow[];
  localidadSnapshots: LocalidadSnapshotRow[];
  faltantes: FaltanteRow[];
  discrepancias: DiscrepanciaRow[];
  aging: AgingTotal;
  duplicadosResumen: DuplicadoRow[];
  duplicadosPagos: DuplicadoRow[];
  /** ids de veterinarios que tienen al menos un pago manual cargado. */
  vetIdsConPagoManual: number[];
  /** Cantidad de análisis por mes (de SistemaVET). Vacío si no está instalado. */
  analisisPorMes: AnalisisTotalMes[];
  _loaded: boolean;
  refresh: () => Promise<void>;
}

const EMPTY_KPIS: KpiSummary = {
  deudaTotal: 0,
  totalCobrado: 0,
  cobradoImputado: 0,
  cobradoSinAsignar: 0,
  saldoPendiente: 0,
  efectividad: 0,
};
const EMPTY_AGING: AgingTotal = { alDia: 0, m3: 0, m6: 0, m9: 0 };

export const useLiveData = create<LiveDataState>()((set) => ({
  kpis: EMPTY_KPIS,
  veterinarios: [],
  viajantes: [],
  desconocidos: [],
  totalesViajante: [],
  totalesLocalidad: [],
  localidadSnapshots: [],
  faltantes: [],
  discrepancias: [],
  aging: EMPTY_AGING,
  duplicadosResumen: [],
  duplicadosPagos: [],
  vetIdsConPagoManual: [],
  analisisPorMes: [],
  _loaded: false,

  refresh: async () => {
    try {
      // Nota: la lectura de análisis de SistemaVET (getAnalisisTotalPorMes) está
      // desactivada por ahora — la página Producción está oculta.
      const [
        kpis, veterinarios, viajantes, desconocidos,
        totalesViajante, totalesLocalidad, localidadSnapshots, faltantes, discrepancias, aging,
        duplicadosResumen, duplicadosPagos, vetIdsConPagoManual,
      ] = await Promise.all([
        getKpis(),
        getAllVeterinarios(),
        getAllViajantes(),
        getDesconocidos(),
        getTotalesPorViajante(),
        getTotalesPorLocalidad(),
        getLocalidadSnapshots(),
        getFaltantes(),
        getDiscrepancias(),
        getAgingTotal(),
        getDuplicados('resumen'),
        getDuplicados('pago'),
        getVetIdsConPagoManual(),
      ]);
      const analisisPorMes: AnalisisTotalMes[] = [];
      set({
        kpis, veterinarios, viajantes, desconocidos,
        totalesViajante, totalesLocalidad, localidadSnapshots, faltantes, discrepancias, aging,
        duplicadosResumen, duplicadosPagos, vetIdsConPagoManual, analisisPorMes,
        _loaded: true,
      });
    } catch (e) {
      console.warn('No se pudieron cargar datos vivos:', e);
      set({ _loaded: true });
    }
  },
}));
