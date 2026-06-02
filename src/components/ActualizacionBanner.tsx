import { useEffect } from 'react';
import { Icon } from './Icon';
import { useUpdater } from '../store/updater';

/**
 * Banner flotante (abajo a la derecha) que avisa cuando hay una versión nueva.
 *
 * Al montarse hace un chequeo silencioso: si no hay update o falla (ej. sin
 * internet) no muestra nada. Cuando hay una versión nueva aparece la tarjeta
 * con "Actualizar ahora". Durante la descarga muestra el progreso y al
 * terminar relanza la app sola.
 */
export const ActualizacionBanner = () => {
  const { status, version, downloaded, total, error, check, install, dismiss } = useUpdater();

  // Chequeo silencioso una vez al montar (cuando ya estás logueado y dentro de
  // la app). No molesta si estás al día o si no hay conexión.
  useEffect(() => {
    check({ silent: true });
  }, [check]);

  // Sólo mostramos el banner para estados "accionables".
  const visible = status === 'available' || status === 'downloading' || status === 'installing' || status === 'error';
  if (!visible) return null;

  const pct = total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : 0;
  const descargando = status === 'downloading' || status === 'installing';

  return (
    <div
      style={{
        position: 'fixed', right: 20, bottom: 20, zIndex: 60,
        width: 340, maxWidth: 'calc(100vw - 40px)',
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 12,
        boxShadow: '0 16px 40px -12px rgba(15, 26, 43, 0.35)',
        padding: '14px 16px',
        animation: 'vc-fadeUp .25s cubic-bezier(0.16,1,0.3,1) both',
      }}
    >
      <div className="flex items-start" style={{ gap: 11 }}>
        <span
          className="flex items-center justify-center shrink-0"
          style={{
            width: 30, height: 30, borderRadius: 8,
            background: status === 'error' ? 'var(--negative-bg)' : 'var(--brand-soft)',
            color: status === 'error' ? 'var(--negative)' : 'var(--brand)',
            border: `1px solid ${status === 'error' ? 'var(--negative-line)' : 'var(--brand-line)'}`,
            marginTop: 1,
          }}
        >
          <Icon
            name={status === 'error' ? 'alert-triangle' : 'download-cloud'}
            size={14}
            style={descargando ? { animation: 'vc-spin 1.1s linear infinite' } : undefined}
          />
        </span>
        <div className="flex-1 min-w-0">
          {status === 'error' ? (
            <>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>No se pudo actualizar</div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2, lineHeight: 1.4, wordBreak: 'break-word' }}>
                {error}
              </div>
            </>
          ) : descargando ? (
            <>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
                {status === 'installing' ? 'Instalando…' : 'Descargando actualización…'}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                {status === 'installing'
                  ? 'La app se va a reiniciar en un momento.'
                  : total > 0 ? `${pct}%` : 'Iniciando descarga…'}
              </div>
              <div style={{ marginTop: 8, height: 6, borderRadius: 99, background: 'var(--surface-3)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${total > 0 ? pct : 15}%`, background: 'var(--brand)', borderRadius: 99, transition: 'width .2s ease' }} />
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>Hay una versión nueva</div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2, lineHeight: 1.4 }}>
                Versión {version} disponible. Actualizá para tener las últimas mejoras.
              </div>
            </>
          )}
        </div>
      </div>

      {/* Acciones — sólo cuando no está descargando */}
      {!descargando && (
        <div className="flex items-center justify-end" style={{ gap: 8, marginTop: 12 }}>
          <button onClick={dismiss} className="vc-btn-ghost" style={{ height: 30, fontSize: 12 }}>
            {status === 'error' ? 'Cerrar' : 'Después'}
          </button>
          {status !== 'error' && (
            <button onClick={install} className="vc-btn-primary" style={{ height: 30, fontSize: 12 }}>
              <Icon name="download-cloud" size={12} strokeWidth={2.2} /> Actualizar ahora
            </button>
          )}
          {status === 'error' && (
            <button onClick={() => check()} className="vc-btn-primary" style={{ height: 30, fontSize: 12 }}>
              <Icon name="refresh-cw" size={12} strokeWidth={2.2} /> Reintentar
            </button>
          )}
        </div>
      )}
    </div>
  );
};
