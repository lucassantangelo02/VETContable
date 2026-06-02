import { Icon } from './Icon';
import { useLiveData } from '../store/liveData';
import { fmtAR } from '../lib/format';

interface Props {
  /** Si true muestra la lista expandida con los nombres. */
  expanded?: boolean;
  /** CTA opcional: "Ir a faltantes" o similar. */
  onClick?: () => void;
}

/**
 * Banner de alerta para veterinarios sin viajante asignado.
 * Si no hay desconocidos, no renderiza nada.
 *
 * Rediseño: fondo neutro de tarjeta con borde izquierdo navy/negative y
 * un ícono semántico en lugar de un panel rojo entero.
 */
export const AlertaDesconocidos = ({ expanded = false, onClick }: Props) => {
  const desconocidos = useLiveData((s) => s.desconocidos);
  if (desconocidos.length === 0) return null;
  const totalPagado = desconocidos.reduce((s, d) => s + d.pagado, 0);

  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--negative-line)',
        borderLeft: '3px solid var(--negative)',
        borderRadius: 14,
        boxShadow: 'var(--shadow-card)',
        overflow: 'hidden',
        animation: 'vc-fadeUp .3s cubic-bezier(0.16,1,0.3,1) both',
      }}
    >
      <div className="flex items-center" style={{ gap: 14, padding: '12px 16px' }}>
        <span
          className="flex items-center justify-center shrink-0"
          style={{
            width: 28, height: 28, borderRadius: 8,
            background: 'var(--negative-bg)',
            color: 'var(--negative)',
            border: '1px solid var(--negative-line)',
          }}
        >
          <Icon name="alert-triangle" size={14} strokeWidth={2} />
        </span>
        <div className="flex-1 min-w-0">
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
            {desconocidos.length} pago{desconocidos.length > 1 ? 's' : ''} sin imputar
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 1 }}>
            {fmtAR(totalPagado)} detectados en cobranzas sin coincidencia con un veterinario registrado.
            Agregalos a la lista de veterinarios para imputarlos correctamente.
          </div>
        </div>
        {onClick && (
          <button
            onClick={onClick}
            className="vc-btn-ghost shrink-0"
            style={{ height: 30, fontSize: 12 }}
          >
            Resolver
            <Icon name="arrow-right" size={12} />
          </button>
        )}
      </div>

      {expanded && (
        <ul
          style={{
            listStyle: 'none', margin: 0, padding: 0,
            borderTop: '1px solid var(--line-2)',
            background: 'var(--surface-2)',
          }}
        >
          {desconocidos.map((d, i) => (
            <li
              key={d.nombre}
              className="flex items-center"
              style={{
                gap: 10, padding: '10px 16px',
                borderBottom: i === desconocidos.length - 1 ? 'none' : '1px solid var(--line-2)',
                animation: `vc-softIn .22s ${i * 0.03}s cubic-bezier(0.16,1,0.3,1) both`,
              }}
            >
              <span
                style={{
                  width: 6, height: 6, borderRadius: 99,
                  background: 'var(--negative)', flexShrink: 0,
                }}
              />
              <span
                className="flex-1"
                style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--ink)' }}
              >
                {d.nombre}
              </span>
              <span
                className="tabular"
                style={{ fontSize: 12, color: 'var(--ink-2)' }}
              >
                pagó <span style={{ color: 'var(--positive)', fontWeight: 600 }}>{fmtAR(d.pagado)}</span>
              </span>
              {d.deuda > 0 && (
                <span
                  className="tabular"
                  style={{ fontSize: 12, color: 'var(--ink-2)' }}
                >
                  · debe <span style={{ color: 'var(--negative)', fontWeight: 600 }}>{fmtAR(d.deuda)}</span>
                </span>
              )}
              <span
                style={{
                  fontSize: 10,
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--negative)',
                  background: 'var(--negative-bg)',
                  border: '1px solid var(--negative-line)',
                  padding: '2px 6px',
                  borderRadius: 4,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                {d.detectado_en === 'ambos' ? 'cob + comp' : d.detectado_en === 'cobranzas' ? 'cobranzas' : 'comprobantes'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
