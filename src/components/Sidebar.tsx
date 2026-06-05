import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Icon } from './Icon';
import { useConfig } from '../store/config';
import { useLiveData } from '../store/liveData';
import { useSession } from '../store/session';
import { getConfigValue, setConfigValue } from '../lib/repository';

interface NavItem {
  id: string;
  label: string;
  icon: string;
  path: string;
}

/**
 * Rediseño: navegación agrupada en 3 secciones con etiquetas micro
 * (Trabajo / Movimientos / Datos) en lugar de un único nav suelto.
 * Mantenemos exactamente los mismos paths y los mismos ids.
 */
interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Trabajo',
    items: [
      { id: 'inicio',       label: 'Inicio',               icon: 'house',          path: '/' },
      { id: 'dashboard',    label: 'Dashboard',            icon: 'gauge',          path: '/dashboard' },
      { id: 'produccion',   label: 'Producción',           icon: 'trending-up',    path: '/produccion' },
      { id: 'resumen',      label: 'Resumen',              icon: 'clipboard-list', path: '/resumen' },
      { id: 'totales',      label: 'Totales por viajante', icon: 'route',          path: '/totales' },
    ],
  },
  {
    label: 'Movimientos',
    items: [
      { id: 'comprobantes', label: 'Comprobantes',         icon: 'file-stack',     path: '/comprobantes' },
      { id: 'cobranzas',    label: 'Cobranzas',            icon: 'hand-coins',     path: '/cobranzas' },
    ],
  },
  {
    label: 'Datos',
    items: [
      { id: 'maestro',      label: 'Veterinarios',         icon: 'paw-print',      path: '/maestro' },
      { id: 'faltantes',    label: 'Faltantes',            icon: 'triangle-alert', path: '/faltantes' },
      { id: 'logs',         label: 'Logs',                 icon: 'scroll-text',    path: '/logs' },
    ],
  },
];

interface SidebarProps {
  onOpenConfig: () => void;
  onOpenHistorial: () => void;
}

export const Sidebar = ({ onOpenConfig, onOpenHistorial }: SidebarProps) => {
  const driveCredentialsConfigured = useConfig((s) => s.driveCredentialsConfigured);
  const refreshLiveData = useLiveData((s) => s.refresh);
  // Datos vivos para calcular el badge de alertas dinámicamente.
  // No incluimos `faltantes` (vets sin resumen subido), porque eso es normal
  // cuando un vet no trabajó en el período — no es una alerta.
  const desconocidos = useLiveData((s) => s.desconocidos);
  const duplicadosResumen = useLiveData((s) => s.duplicadosResumen);
  const duplicadosPagos = useLiveData((s) => s.duplicadosPagos);
  const alertasCount =
    desconocidos.length + duplicadosResumen.length + duplicadosPagos.length;

  const theme = useConfig((s) => s.theme);
  const toggleTheme = useConfig((s) => s.toggleTheme);

  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const sessionUser = useSession((s) => s.user);
  const logout = useSession((s) => s.logout);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  // Carga el último sync timestamp desde SQLite al montar
  useEffect(() => {
    getConfigValue<number | null>('lastSyncAt', null).then((ts) => {
      if (ts) setLastSyncAt(ts);
    }).catch(() => {});
  }, []);

  // Re-render cada minuto para que el "hace X min/horas/días" se mantenga
  // actualizado sin tener que navegar ni recargar.
  const [, setNowTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setNowTick((n) => n + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const startSync = async () => {
    if (syncing) return;

    if (!driveCredentialsConfigured) {
      setLastResult({ ok: false, msg: 'Configurá Drive primero.' });
      setTimeout(() => setLastResult(null), 5000);
      return;
    }

    setSyncing(true);
    setLastResult(null);

    try {
      const { syncFromDrive } = await import('../lib/sync');
      const result = await syncFromDrive();
      setLastSyncAt(result.finishedAt);
      if (result.ok) {
        setConfigValue('lastSyncAt', result.finishedAt).catch(() => {});
      }

      let summary: string;
      if (!result.ok) {
        summary = `Errores: ${result.errores[0] || 'desconocido'}${result.errores.length > 1 ? ` (+${result.errores.length - 1} más)` : ''}`;
      } else if (result.noChanges) {
        summary = 'Sin archivos nuevos · vista actualizada';
      } else {
        summary = `${result.archivosResumenes} resúmenes · ${result.archivosCobranzas} cobranzas · ${result.pagosProcesados} pagos · ${result.desconocidosDetectados} desconocidos`;
      }
      setLastResult({ ok: result.ok, msg: summary });

      if (result.ok) {
        // Refrescamos la copia de la base de SistemaVET para que el volumen de
        // análisis quede actualizado junto con el resto.
        try {
          const { refreshAnalisisCache } = await import('../lib/analisis');
          await refreshAnalisisCache();
        } catch { /* SistemaVET ausente */ }
        await refreshLiveData();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setLastResult({ ok: false, msg });
    } finally {
      setTimeout(() => setSyncing(false), 400);
      setTimeout(() => setLastResult(null), 8000);
    }
  };

  // Formato relativo "hace X" para la última sync.
  // Segundos → minutos → horas (hasta 24h) → días.
  const formatRelative = (ts: number | null): string => {
    if (!ts) return 'nunca';
    const sec = Math.floor((Date.now() - ts) / 1000);
    if (sec < 60) return 'recién';
    const min = Math.floor(sec / 60);
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
    const d = Math.floor(h / 24);
    return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
  };

  // Iniciales para el avatar del usuario
  const initials = (sessionUser || 'U').slice(0, 2).toUpperCase();

  return (
    <aside
      className="shrink-0 h-screen sticky top-0 flex flex-col z-10"
      style={{
        width: 248,
        background: 'var(--surface-2)',
        borderRight: '1px solid var(--line)',
      }}
    >
      {/* Brand row — logo + wordmark sutil */}
      <div className="flex items-center gap-2.5" style={{ padding: '18px 18px 16px' }}>
        <img
          src="/logo-vetcobranzas.png"
          alt="Dorronsoro"
          className="shrink-0"
          style={{
            width: 30, height: 30, borderRadius: 8,
            objectFit: 'contain',
          }}
        />
        <div className="min-w-0" style={{ lineHeight: 1.2 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink)' }}>
            Dorronsoro
          </div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>
            Sistema contable
          </div>
        </div>
      </div>

      {/* Sync card — estado compacto + acción al lado, no un botón gigante.
          Mantenemos exactamente el mismo handler startSync y el mismo store. */}
      <div className="vc-sync-card" style={{ margin: '0 14px 12px' }}>
        <div className="flex items-center gap-2">
          <span
            className={lastSyncAt ? 'pulse-dot' : ''}
            style={{
              width: 6, height: 6, borderRadius: 99,
              background: lastResult && !lastResult.ok
                ? 'var(--attention)'
                : lastSyncAt ? 'var(--positive)' : 'var(--faded)',
              boxShadow: lastSyncAt && !(lastResult && !lastResult.ok)
                ? '0 0 0 3px rgba(12, 110, 71, 0.12)'
                : 'none',
              flexShrink: 0,
            }}
          />
          <div className="flex-1 min-w-0">
            <div style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.2 }}>
              {syncing ? 'Sincronizando…' : driveCredentialsConfigured ? 'Drive sincronizado' : 'Drive no configurado'}
            </div>
            <div
              style={{ fontSize: 12, color: 'var(--ink)', fontWeight: 500, marginTop: 1 }}
              className="truncate"
            >
              {syncing ? 'en curso' : formatRelative(lastSyncAt)}
            </div>
          </div>
          <button
            onClick={startSync}
            disabled={syncing}
            title="Sincronizar ahora"
            className="vc-sync-btn"
          >
            <Icon
              name="refresh-cw"
              size={13}
              style={{
                animation: syncing ? 'vc-spin 1.1s linear infinite' : 'none',
              }}
            />
          </button>
        </div>
        {lastResult && (
          <div
            style={{
              marginTop: 8,
              padding: '6px 8px',
              borderRadius: 6,
              fontSize: 10.5,
              lineHeight: 1.35,
              background: lastResult.ok ? 'var(--positive-bg)' : 'var(--negative-bg)',
              color: lastResult.ok ? 'var(--positive)' : 'var(--negative)',
              border: `1px solid ${lastResult.ok ? 'var(--positive-line)' : 'var(--negative-line)'}`,
              animation: 'vc-fadeUp .25s cubic-bezier(0.16,1,0.3,1) both',
            }}
          >
            {lastResult.ok ? '✓ ' : '✗ '}{lastResult.msg}
          </div>
        )}
      </div>

      {/* Nav groups */}
      <nav className="flex-1 overflow-y-auto scroll-thin" style={{ padding: '6px 14px 12px' }}>
        {NAV_GROUPS.map((group, gi) => (
          <div key={group.label} style={{ marginBottom: gi === NAV_GROUPS.length - 1 ? 0 : 14 }}>
            <div
              style={{
                fontSize: 10, fontWeight: 600,
                textTransform: 'uppercase', letterSpacing: '0.1em',
                color: 'var(--faded)',
                padding: '6px 8px',
              }}
            >
              {group.label}
            </div>
            <ul className="space-y-px" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {group.items.map((item, i) => {
                const isActive = location.pathname === item.path;
                const badge = item.id === 'faltantes' && alertasCount > 0 ? alertasCount : null;
                return (
                  <li key={item.id} style={{ animation: `vc-slideIn .3s ${0.04 + i * 0.03}s both cubic-bezier(0.16,1,0.3,1)` }}>
                    <NavButton
                      to={item.path}
                      icon={item.icon}
                      label={item.label}
                      badge={badge}
                      isActive={isActive}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer — acciones secundarias + user */}
      <div style={{ padding: '10px 14px 14px', borderTop: '1px solid var(--line)' }}>
        <div className="flex" style={{ gap: 4, marginBottom: 8 }}>
          <FooterBtn icon="calendar-clock" label="Historial" onClick={onOpenHistorial} />
          <FooterBtn icon="settings" label="Configuración" onClick={onOpenConfig} />
        </div>
        <div
          className="flex items-center"
          style={{ gap: 6, padding: '6px 8px', borderRadius: 8 }}
        >
          <div
            className="flex items-center justify-center shrink-0"
            style={{
              width: 28, height: 28, borderRadius: 99,
              background: 'var(--surface-3)', color: 'var(--ink-2)',
              border: '1px solid var(--line)',
              fontSize: 10.5, fontWeight: 600,
            }}
          >
            {initials}
          </div>
          <div className="flex-1 min-w-0 text-left">
            <div className="truncate" style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)' }}>
              {sessionUser || 'Usuario'}
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>
              Administradora
            </div>
          </div>
          <button
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            className="shrink-0"
            style={{
              width: 28, height: 28, border: 'none',
              background: 'transparent', color: 'var(--muted)',
              borderRadius: 6, cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              transition: 'background 100ms ease, color 100ms ease',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface)'; e.currentTarget.style.color = 'var(--ink)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--muted)'; }}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={14} />
          </button>
          <button
            onClick={handleLogout}
            title="Cerrar sesión"
            className="shrink-0"
            style={{
              width: 28, height: 28, border: 'none',
              background: 'transparent', color: 'var(--muted)',
              borderRadius: 6, cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              transition: 'background 100ms ease, color 100ms ease',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface)'; e.currentTarget.style.color = 'var(--negative)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--muted)'; }}
          >
            <Icon name="log-out" size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
};

/* ───── Subcomponentes internos ───── */

const NavButton = ({
  to, icon, label, badge, isActive,
}: { to: string; icon: string; label: string; badge: number | null; isActive: boolean }) => {
  const navigate = useNavigate();
  return (
    <button
      onClick={() => navigate(to)}
      className="w-full text-left no-tap-highlight"
      style={{
        position: 'relative',
        height: 32,
        padding: '0 10px',
        border: 'none',
        borderRadius: 6,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        fontSize: 13,
        fontFamily: 'var(--font-sans)',
        cursor: 'pointer',
        background: isActive ? 'var(--surface-3)' : 'transparent',
        color: isActive ? 'var(--ink)' : 'var(--ink-2)',
        fontWeight: isActive ? 600 : 500,
        transition: 'background 100ms ease, color 100ms ease',
      }}
      onMouseEnter={(e) => {
        if (!isActive) e.currentTarget.style.background = 'var(--surface-2)';
      }}
      onMouseLeave={(e) => {
        if (!isActive) e.currentTarget.style.background = 'transparent';
      }}
    >
      {isActive && (
        <span
          style={{
            position: 'absolute',
            left: -8, top: 8, bottom: 8,
            width: 2, borderRadius: 99,
            background: 'var(--brand)',
          }}
        />
      )}
      <Icon
        name={icon}
        size={16}
        strokeWidth={isActive ? 1.95 : 1.7}
        style={{ color: isActive ? 'var(--brand)' : 'var(--muted)' }}
      />
      <span className="flex-1 text-left">{label}</span>
      {badge !== null && (
        <span
          style={{
            minWidth: 18, height: 18, padding: '0 5px',
            borderRadius: 99,
            border: '1px solid',
            fontSize: 10.5, fontWeight: 600,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontVariantNumeric: 'tabular-nums',
            background: isActive ? 'var(--ink)' : 'var(--negative-bg)',
            color: isActive ? 'var(--bg)' : 'var(--negative)',
            borderColor: isActive ? 'var(--ink)' : 'var(--negative-line)',
          }}
        >
          {badge}
        </span>
      )}
    </button>
  );
};

const FooterBtn = ({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) => (
  <button
    onClick={onClick}
    style={{
      flex: 1,
      display: 'flex',
      alignItems: 'center',
      gap: 7,
      height: 30,
      padding: '0 10px',
      border: '1px solid transparent',
      background: 'transparent',
      borderRadius: 6,
      fontSize: 12,
      color: 'var(--ink-2)',
      fontFamily: 'var(--font-sans)',
      cursor: 'pointer',
      transition: 'background 100ms ease, border-color 100ms ease',
    }}
    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface)'; e.currentTarget.style.borderColor = 'var(--line)'; }}
    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent'; }}
  >
    <Icon name={icon} size={13} style={{ color: 'var(--muted)' }} />
    <span>{label}</span>
  </button>
);
