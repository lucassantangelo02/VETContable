import { ReactNode, lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { BootLoader } from './components/BootLoader';
import { useSession } from './store/session';
import { Login } from './pages/Login';
import { Inicio } from './pages/Inicio';

/*
  Code splitting: las páginas internas se cargan bajo demanda en chunks
  separados, no en el bundle inicial. Solo `Login` e `Inicio` viajan en el
  arranque (son lo primero que ve el usuario). Esto baja el JS que el WebView
  tiene que parsear al inicio — en máquinas modestas se nota directo en el
  tiempo de "abro el .exe → ya puedo escribir mi usuario".

  Cada `lazy()` genera un chunk independiente que Vite descubre al hacer build.
  Cuando el usuario navega a esa ruta por primera vez, el chunk se carga del
  disco local (Tauri sirve desde el bundle, sin red) y queda cacheado en memoria.
*/
const Dashboard       = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Resumen         = lazy(() => import('./pages/Resumen').then((m) => ({ default: m.Resumen })));
const TotalesViajante = lazy(() => import('./pages/TotalesViajante').then((m) => ({ default: m.TotalesViajante })));
const Comprobantes    = lazy(() => import('./pages/Comprobantes').then((m) => ({ default: m.Comprobantes })));
const Cobranzas       = lazy(() => import('./pages/Cobranzas').then((m) => ({ default: m.Cobranzas })));
const Maestro         = lazy(() => import('./pages/Maestro').then((m) => ({ default: m.Maestro })));
const Produccion      = lazy(() => import('./pages/Produccion').then((m) => ({ default: m.Produccion })));
const Faltantes       = lazy(() => import('./pages/Faltantes').then((m) => ({ default: m.Faltantes })));
const Logs            = lazy(() => import('./pages/Logs').then((m) => ({ default: m.Logs })));

/**
 * Fallback mientras se carga un chunk lazy. Lo dejamos sutil porque los chunks
 * en Tauri se cargan rapidísimo (disco local), pero por las dudas usamos un
 * spinner pequeño en lugar de pantalla vacía.
 */
const PageFallback = () => (
  <div className="flex-1 min-h-[200px] flex items-center justify-center">
    <div
      className="w-5 h-5 rounded-full border-2 border-[#185FA5] border-t-transparent"
      style={{ animation: 'vc-spin 0.7s linear infinite' }}
    />
  </div>
);

/**
 * Guard de rutas protegidas.
 *
 * Dos cosas a la vez:
 *   1. Si no hay sesión → redirige a /login conservando la ruta original
 *      en `location.state.from`.
 *   2. Si hay sesión → recién acá monta el BootLoader, que es lo que dispara
 *      seed de SQLite + carga de stores. Antes esto envolvía a TODA la app
 *      incluyendo el login, así que la DB inicializaba ANTES del primer
 *      paint del login (la pantalla se quedaba unos cientos de ms en blanco
 *      o en el splash). Moviéndolo acá adentro, el login aparece al instante
 *      y la DB solo se levanta cuando realmente hace falta.
 */
const RequireAuth = ({ children }: { children: ReactNode }) => {
  const isAuth = useSession((s) => s.isAuthenticated);
  const location = useLocation();
  if (!isAuth) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <BootLoader>{children}</BootLoader>;
};

export default function App() {
  return (
    <HashRouter>
      <Routes>
        {/* Ruta pública — el login NO espera a que la DB esté lista */}
        <Route path="/login" element={<Login />} />

        {/* Rutas protegidas — pasan por el guard y luego por el BootLoader.
            Las pages lazy se envuelven en <Suspense> a nivel del Outlet
            (un wrapper acá en lugar de uno por ruta evita re-mounts del
            spinner al cambiar de tab interno). */}
        <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
          <Route path="/" element={<Inicio />} />
          <Route path="/dashboard"    element={<Suspense fallback={<PageFallback />}><Dashboard /></Suspense>} />
          <Route path="/resumen"      element={<Suspense fallback={<PageFallback />}><Resumen /></Suspense>} />
          <Route path="/totales"      element={<Suspense fallback={<PageFallback />}><TotalesViajante /></Suspense>} />
          <Route path="/produccion"   element={<Suspense fallback={<PageFallback />}><Produccion /></Suspense>} />
          <Route path="/comprobantes" element={<Suspense fallback={<PageFallback />}><Comprobantes /></Suspense>} />
          <Route path="/cobranzas"    element={<Suspense fallback={<PageFallback />}><Cobranzas /></Suspense>} />
          <Route path="/maestro"      element={<Suspense fallback={<PageFallback />}><Maestro /></Suspense>} />
          <Route path="/faltantes"    element={<Suspense fallback={<PageFallback />}><Faltantes /></Suspense>} />
          <Route path="/logs"         element={<Suspense fallback={<PageFallback />}><Logs /></Suspense>} />
        </Route>

        {/* Fallback: cualquier otra ruta vuelve a inicio (que a su vez
            forzará login si no hay sesión). */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
