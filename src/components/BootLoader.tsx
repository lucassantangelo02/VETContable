import { ReactNode, useEffect, useState } from 'react';
import { runSeederIfNeeded } from '../lib/seed';
import { useConfig, ensureDefaultDriveCredentials } from '../store/config';
import { useHistorial } from '../store/historial';
import { useLiveData } from '../store/liveData';
import { isTauri } from '../lib/db';

interface BootLoaderProps {
  children: ReactNode;
}

type Status =
  | { phase: 'starting' }
  | { phase: 'seeding' }
  | { phase: 'loading_stores' }
  | { phase: 'ready' }
  | { phase: 'error'; message: string };

/**
 * Componente que se monta al inicio y bloquea el render del resto de la app
 * hasta que SQLite esté lista, los datos iniciales sembrados y los stores cargados.
 *
 * También se encarga de aplicar el tema (light/dark) al <html> sincronizándolo
 * con el store de config. La clase `.dark` activa la paleta navy definida en
 * index.css; sin la clase queda la paleta paper-warm por defecto.
 */
export const BootLoader = ({ children }: BootLoaderProps) => {
  const [status, setStatus] = useState<Status>({ phase: 'starting' });
  const loadConfig = useConfig((s) => s.loadFromDb);
  const loadHistorial = useHistorial((s) => s.loadFromDb);
  const loadLiveData = useLiveData((s) => s.refresh);
  const theme = useConfig((s) => s.theme);

  // Sincroniza la clase `.dark` del <html> con el theme del store. Esto cubre:
  //   - El load inicial: cuando loadConfig() trae el theme persistido en SQLite
  //   - Cualquier toggle posterior desde el sidebar
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        if (mounted) setStatus({ phase: 'seeding' });
        await runSeederIfNeeded();
        // Aplica las credenciales de Drive embebidas (si el build las trae y aún
        // no hay configuradas) antes de cargar la config al store.
        await ensureDefaultDriveCredentials();
        // Refresca la copia de la base de SistemaVET (si está instalado) para
        // que los datos de análisis estén disponibles al cargar los stores.
        try {
          const { refreshAnalisisCache } = await import('../lib/analisis');
          await refreshAnalisisCache();
        } catch { /* SistemaVET ausente: seguimos sin análisis */ }

        if (mounted) setStatus({ phase: 'loading_stores' });
        await Promise.all([loadConfig(), loadHistorial(), loadLiveData()]);

        if (mounted) setStatus({ phase: 'ready' });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error('Error en boot:', e);
        if (mounted) setStatus({ phase: 'error', message: msg });
      }
    })();

    return () => { mounted = false; };
  }, [loadConfig, loadHistorial, loadLiveData]);

  if (status.phase === 'ready') return <>{children}</>;
  if (status.phase === 'error') return <BootError message={status.message} />;
  return <BootScreen status={status} />;
};

/* ───── UI del splash ───── */

const messages: Record<Exclude<Status['phase'], 'ready' | 'error'>, string> = {
  starting: 'Iniciando…',
  seeding: 'Preparando la base de datos por primera vez…',
  loading_stores: 'Cargando configuración…',
};

const BootScreen = ({ status }: { status: Status }) => {
  if (status.phase === 'ready' || status.phase === 'error') return null;
  return (
    <div
      className="fixed inset-0 flex flex-col items-center justify-center"
      style={{ background: 'var(--bg)' }}
    >
      <img
        src="/logo-vetcobranzas.png"
        alt="Dorronsoro"
        style={{
          width: 48, height: 48, borderRadius: 10,
          objectFit: 'contain',
          marginBottom: 18,
        }}
      />
      <div style={{ fontSize: 20, fontWeight: 600, color: 'var(--ink)', marginBottom: 4, letterSpacing: '-0.01em' }}>
        VETContable
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 22 }}>
        Sistema contable · Laboratorio Dorronsoro
      </div>
      <div className="flex items-center" style={{ gap: 10 }}>
        <div
          style={{
            width: 16, height: 16, borderRadius: 99,
            border: '2px solid var(--line-strong)',
            borderTopColor: 'var(--brand)',
            animation: 'vc-spin 0.7s linear infinite',
          }}
        />
        <span style={{ fontSize: 12, color: 'var(--ink-2)', fontWeight: 500 }}>
          {messages[status.phase]}
        </span>
      </div>
      {!isTauri() && (
        <div
          style={{
            marginTop: 28, padding: '8px 14px', borderRadius: 8,
            background: 'var(--attention-bg)',
            color: 'var(--attention)',
            border: '1px solid var(--attention-line)',
            fontSize: 11, fontWeight: 500,
          }}
        >
          Modo navegador (datos en memoria · no persisten)
        </div>
      )}
    </div>
  );
};

const BootError = ({ message }: { message: string }) => (
  <div
    className="fixed inset-0 flex flex-col items-center justify-center"
    style={{ background: 'var(--bg)', padding: 32 }}
  >
    <div
      className="flex items-center justify-center"
      style={{
        width: 56, height: 56, borderRadius: 12,
        background: 'var(--negative-bg)', color: 'var(--negative)',
        border: '1px solid var(--negative-line)',
        marginBottom: 14, fontSize: 22,
      }}
    >
      ⚠
    </div>
    <div style={{ fontSize: 20, fontWeight: 600, color: 'var(--ink)', marginBottom: 4, letterSpacing: '-0.01em' }}>
      No se pudo iniciar
    </div>
    <div
      className="text-center"
      style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 14, maxWidth: 420, lineHeight: 1.5 }}
    >
      Ocurrió un error al inicializar la base de datos. Probá cerrar y volver a abrir la app.
      Si el problema persiste, contactanos.
    </div>
    <pre
      className="mono"
      style={{
        fontSize: 10.5, color: 'var(--faded)',
        background: 'var(--surface)', border: '1px solid var(--line)',
        borderRadius: 8, padding: '10px 12px', maxWidth: 520, overflowX: 'auto',
      }}
    >
      {message}
    </pre>
  </div>
);
