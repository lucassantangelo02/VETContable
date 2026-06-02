/**
 * Estado del actualizador automático.
 *
 * Usa el plugin oficial `@tauri-apps/plugin-updater`, que:
 *   1. Lee el endpoint configurado en tauri.conf.json (latest.json del último
 *      release de GitHub).
 *   2. Compara la versión del release con la versión instalada.
 *   3. Si hay una nueva, baja el instalador, verifica su firma con la pubkey
 *      embebida y lo aplica. Después relanzamos la app con `plugin-process`.
 *
 * El objeto `Update` del plugin no es serializable (tiene métodos), así que lo
 * guardamos en una variable de módulo y en el store dejamos sólo lo que la UI
 * necesita mostrar.
 */

import { create } from 'zustand';
import { isTauri } from '../lib/db';

export type UpdaterStatus =
  | 'idle'        // sin chequear / banner oculto
  | 'checking'    // consultando GitHub
  | 'available'   // hay una versión nueva
  | 'downloading' // bajando el instalador
  | 'installing'  // instalando + por relanzar
  | 'uptodate'    // ya está al día (sólo se muestra en chequeo manual)
  | 'error';

// Objeto Update del plugin (no serializable). Lo retenemos para poder
// descargarlo/instalarlo cuando el usuario confirme.
let pendingUpdate: { downloadAndInstall: (cb: (e: unknown) => void) => Promise<void>; version: string; body?: string } | null = null;

interface UpdaterState {
  status: UpdaterStatus;
  version: string | null;
  notes: string | null;
  downloaded: number;
  total: number;
  error: string | null;
  /** Chequea actualizaciones. `silent` evita mostrar el resultado "al día"/"error". */
  check: (opts?: { silent?: boolean }) => Promise<void>;
  /** Descarga e instala la actualización pendiente y relanza la app. */
  install: () => Promise<void>;
  /** Oculta el banner sin instalar. */
  dismiss: () => void;
}

export const useUpdater = create<UpdaterState>((set) => ({
  status: 'idle',
  version: null,
  notes: null,
  downloaded: 0,
  total: 0,
  error: null,

  check: async (opts) => {
    // Fuera de Tauri (navegador dev) no hay updater.
    if (!isTauri()) {
      if (!opts?.silent) set({ status: 'error', error: 'Las actualizaciones sólo funcionan en la app de escritorio.' });
      return;
    }
    set({ status: 'checking', error: null });
    try {
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check();
      if (update) {
        pendingUpdate = update as unknown as typeof pendingUpdate;
        set({ status: 'available', version: update.version, notes: update.body ?? null });
      } else {
        pendingUpdate = null;
        // En chequeo silencioso no molestamos si ya está al día.
        set({ status: opts?.silent ? 'idle' : 'uptodate' });
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      // En silencioso no mostramos el error (típico: sin internet); sólo logueamos.
      if (opts?.silent) {
        console.warn('Chequeo de actualización falló:', msg);
        set({ status: 'idle' });
      } else {
        set({ status: 'error', error: msg });
      }
    }
  },

  install: async () => {
    if (!pendingUpdate) return;
    set({ status: 'downloading', downloaded: 0, total: 0, error: null });
    try {
      let downloaded = 0;
      await pendingUpdate.downloadAndInstall((event: unknown) => {
        const e = event as { event: string; data?: { contentLength?: number; chunkLength?: number } };
        if (e.event === 'Started') {
          set({ total: e.data?.contentLength ?? 0 });
        } else if (e.event === 'Progress') {
          downloaded += e.data?.chunkLength ?? 0;
          set({ downloaded });
        } else if (e.event === 'Finished') {
          set({ status: 'installing' });
        }
      });
      // Instalado: relanzar la app para que corra la versión nueva.
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      set({ status: 'error', error: msg });
    }
  },

  dismiss: () => set({ status: 'idle', error: null }),
}));
