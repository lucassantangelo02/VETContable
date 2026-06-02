/**
 * Store de sesión.
 *
 * Mantiene en memoria si hay un usuario logueado y quién es. Se respalda
 * en `sessionStorage` para que un refresh del WebView (F5 accidental) no
 * te tire al login, pero NO en `localStorage` — al cerrar la ventana de la
 * app la sesión se descarta y hay que loguearse de nuevo. Es el balance
 * típico para una app interna de oficina.
 *
 * Si querés sesiones persistentes entre reinicios, cambiar `sessionStorage`
 * por `localStorage` en `load`/`persist` abajo. Si querés "siempre pedir
 * login" (más seguro pero más fricción), borrar las llamadas a `persist`
 * y `load` directamente.
 */

import { create } from 'zustand';

const STORAGE_KEY = 'vc.session';

interface PersistedSession {
  user: string;
  loginAt: number;
}

interface SessionState {
  isAuthenticated: boolean;
  user: string | null;
  loginAt: number | null;
  login: (user: string) => void;
  logout: () => void;
}

const load = (): PersistedSession | null => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedSession;
    if (typeof parsed.user !== 'string' || typeof parsed.loginAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
};

const persist = (s: PersistedSession | null) => {
  try {
    if (s) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // sessionStorage puede fallar (modo privado, quota, etc.) — ignoramos:
    // la sesión vive en memoria igual, solo perderemos el "refresh-friendly".
  }
};

const initial = load();

export const useSession = create<SessionState>()((set) => ({
  isAuthenticated: !!initial,
  user: initial?.user ?? null,
  loginAt: initial?.loginAt ?? null,

  login: (user: string) => {
    const payload: PersistedSession = { user, loginAt: Date.now() };
    persist(payload);
    set({ isAuthenticated: true, user: payload.user, loginAt: payload.loginAt });
  },

  logout: () => {
    persist(null);
    set({ isAuthenticated: false, user: null, loginAt: null });
  },
}));
