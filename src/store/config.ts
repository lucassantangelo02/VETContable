import { create } from 'zustand';
import { getConfigValue, setConfigValue } from '../lib/repository';
import { isTauri } from '../lib/db';

/**
 * Lee el JSON de credenciales de Drive desde SQLite. NO está en el store
 * para evitar que cualquier componente lo lea por accidente. Solo lo
 * necesitan las funciones de sincronización al pasarlas al backend Rust.
 */
export async function getDriveCredentialsJson(): Promise<string | null> {
  const json = await getConfigValue<string>('driveCredentialsJson', '');
  return json && json.length > 0 ? json : null;
}

/**
 * Si todavía no hay credenciales de Drive guardadas y el build trae unas
 * embebidas (inyectadas por CI desde un secreto), las aplica automáticamente.
 * Así la app queda conectada a Drive en la primera apertura sin que el usuario
 * pegue nada. Se llama en el boot, antes de cargar la config al store.
 *
 * Es best-effort: si la validación falla igual guarda el JSON (la sync va a
 * reportar el error real más adelante si hiciera falta).
 */
export async function ensureDefaultDriveCredentials(): Promise<void> {
  if (!isTauri()) return;
  try {
    const existing = await getConfigValue<string>('driveCredentialsJson', '');
    if (existing && existing.length > 0) return; // ya configuradas (a mano o antes)

    const { embeddedCredentials, validateCredentials } = await import('../lib/drive');
    const json = await embeddedCredentials();
    if (!json || json.trim().length === 0) return; // build sin secreto

    let email = '';
    let projectId = '';
    try {
      const info = await validateCredentials(json);
      email = info.clientEmail;
      projectId = info.projectId;
    } catch {
      // Guardamos igual; la conexión real se prueba en la sync.
    }

    await setConfigValue('driveCredentialsJson', json);
    await setConfigValue('driveAccountEmail', email);
    await setConfigValue('driveProjectId', projectId);
    await setConfigValue('driveConnected', true);
  } catch (e) {
    console.warn('No se pudieron aplicar las credenciales de Drive embebidas:', e);
  }
}

export type Theme = 'light' | 'dark';

interface ConfigState {
  // Identidad
  labName: string;
  userName: string;
  // UI
  theme: Theme;
  compact: boolean;
  notifications: boolean;
  // Drive
  driveFolderResumenes: string;
  driveFolderCobranzas: string;
  driveAccountEmail: string;
  driveConnected: boolean;
  driveProjectId: string;
  /** Indica si hay credenciales guardadas en SQLite (sin exponer el JSON). */
  driveCredentialsConfigured: boolean;
  // Morosos
  morosos: string[];
  // Estado interno
  _loaded: boolean;
  // Acciones
  loadFromDb: () => Promise<void>;
  setLabName: (n: string) => void;
  setUserName: (n: string) => void;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  setCompact: (b: boolean) => void;
  setNotifications: (b: boolean) => void;
  setDriveFolders: (resumenes: string, cobranzas: string) => void;
  setDriveAccount: (email: string, connected: boolean, projectId?: string) => void;
  /** Guarda el JSON en SQLite y actualiza email/project para la UI. */
  setDriveCredentials: (jsonStr: string, email: string, projectId: string) => Promise<void>;
  /** Borra las credenciales. */
  clearDriveCredentials: () => Promise<void>;
  addMoroso: (name: string) => void;
  removeMoroso: (name: string) => void;
  resetMorosos: () => void;
  resetAll: () => void;
}

const DEFAULT_MOROSOS = [
  'ERRICO RUBEN',
  'MUNICOY RUBEN',
  'CATALANO ARIEL',
  'BUSTINGORRI JOSE',
  'LAPLACETTE JOSE',
  'DEZEO GUILLERMO',
  'RIVAS FERNANDA',
  'GANTUS MARCOS',
  'GRACIELA AIZAGA',
  'SANCHEZ ACOSTA FERNANDO',
];

const DEFAULTS = {
  labName: 'Laboratorio Dorronsoro',
  userName: 'Martín',
  theme: 'light' as Theme,
  compact: true,
  notifications: true,
  driveFolderResumenes: '1rGTUWOcDktxxTpQH1lDVyeNCNZDzreiu',
  driveFolderCobranzas: '1D-k7nROeLQ_HSwIeel96jU1IoMMs88W1',
  driveAccountEmail: '',
  driveConnected: false,
  driveProjectId: '',
  driveCredentialsConfigured: false,
  morosos: DEFAULT_MOROSOS,
};

/** Helper: persiste un valor a la DB sin bloquear la UI. */
const persist = (key: string, value: unknown) => {
  setConfigValue(key, value).catch((e) =>
    console.warn(`Error guardando ${key} en DB:`, e)
  );
};

export const useConfig = create<ConfigState>()((set, get) => ({
  ...DEFAULTS,
  _loaded: false,

  /** Carga la configuración desde SQLite. Se llama una vez al boot. */
  loadFromDb: async () => {
    try {
      const [
        labName, userName, theme, compact, notifications,
        driveFolderResumenes, driveFolderCobranzas,
        driveAccountEmail, driveConnected, driveProjectId, morosos,
        driveCredsRaw,
      ] = await Promise.all([
        getConfigValue('labName', DEFAULTS.labName),
        getConfigValue('userName', DEFAULTS.userName),
        getConfigValue<Theme>('theme', DEFAULTS.theme),
        getConfigValue('compact', DEFAULTS.compact),
        getConfigValue('notifications', DEFAULTS.notifications),
        getConfigValue('driveFolderResumenes', DEFAULTS.driveFolderResumenes),
        getConfigValue('driveFolderCobranzas', DEFAULTS.driveFolderCobranzas),
        getConfigValue('driveAccountEmail', DEFAULTS.driveAccountEmail),
        getConfigValue('driveConnected', DEFAULTS.driveConnected),
        getConfigValue('driveProjectId', DEFAULTS.driveProjectId),
        getConfigValue<string[]>('morosos', DEFAULTS.morosos),
        getConfigValue<string>('driveCredentialsJson', ''),
      ]);
      set({
        labName, userName, theme, compact, notifications,
        driveFolderResumenes, driveFolderCobranzas,
        driveAccountEmail, driveConnected, driveProjectId, morosos,
        driveCredentialsConfigured: !!driveCredsRaw && driveCredsRaw.length > 0,
        _loaded: true,
      });
    } catch (e) {
      console.warn('No se pudo cargar config desde DB, usando defaults:', e);
      set({ _loaded: true });
    }
  },

  setLabName: (n) => { set({ labName: n }); persist('labName', n); },
  setUserName: (n) => { set({ userName: n }); persist('userName', n); },
  setTheme: (t) => { set({ theme: t }); persist('theme', t); },
  toggleTheme: () => {
    const next = get().theme === 'light' ? 'dark' : 'light';
    set({ theme: next });
    persist('theme', next);
  },
  setCompact: (b) => { set({ compact: b }); persist('compact', b); },
  setNotifications: (b) => { set({ notifications: b }); persist('notifications', b); },
  setDriveFolders: (resumenes, cobranzas) => {
    set({ driveFolderResumenes: resumenes, driveFolderCobranzas: cobranzas });
    persist('driveFolderResumenes', resumenes);
    persist('driveFolderCobranzas', cobranzas);
  },
  setDriveAccount: (email, connected, projectId) => {
    set({
      driveAccountEmail: email,
      driveConnected: connected,
      ...(projectId !== undefined ? { driveProjectId: projectId } : {}),
    });
    persist('driveAccountEmail', email);
    persist('driveConnected', connected);
    if (projectId !== undefined) persist('driveProjectId', projectId);
  },
  setDriveCredentials: async (jsonStr, email, projectId) => {
    await setConfigValue('driveCredentialsJson', jsonStr);
    set({
      driveAccountEmail: email,
      driveProjectId: projectId,
      driveConnected: true,
      driveCredentialsConfigured: true,
    });
    persist('driveAccountEmail', email);
    persist('driveProjectId', projectId);
    persist('driveConnected', true);
  },
  clearDriveCredentials: async () => {
    await setConfigValue('driveCredentialsJson', '');
    set({
      driveAccountEmail: '',
      driveProjectId: '',
      driveConnected: false,
      driveCredentialsConfigured: false,
    });
    persist('driveAccountEmail', '');
    persist('driveProjectId', '');
    persist('driveConnected', false);
  },
  addMoroso: (name) => {
    const upper = name.toUpperCase();
    const cur = get().morosos;
    if (cur.includes(upper)) return;
    const next = [...cur, upper];
    set({ morosos: next });
    persist('morosos', next);
  },
  removeMoroso: (name) => {
    const next = get().morosos.filter((m) => m !== name);
    set({ morosos: next });
    persist('morosos', next);
  },
  resetMorosos: () => {
    set({ morosos: [] });
    persist('morosos', []);
  },
  resetAll: () => {
    set({ ...DEFAULTS });
    Object.entries(DEFAULTS).forEach(([k, v]) => persist(k, v));
  },
}));
