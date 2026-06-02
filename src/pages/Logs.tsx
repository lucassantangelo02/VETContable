import { useEffect, useMemo, useState, useCallback } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { getLogs, clearLogs, LogRow } from '../lib/repository';

type Nivel = 'all' | 'info' | 'warn' | 'error';

const formatFecha = (ts: number) => {
  const d = new Date(ts);
  return d.toLocaleString('es-AR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
};

const NIVEL_META: Record<Exclude<Nivel, 'all'>, { color: string; bg: string; line: string; icon: string }> = {
  info:  { color: 'var(--brand)',     bg: 'var(--brand-soft)',     line: 'var(--brand-line)',     icon: 'check-circle-2' },
  warn:  { color: 'var(--attention)', bg: 'var(--attention-bg)',   line: 'var(--attention-line)', icon: 'triangle-alert' },
  error: { color: 'var(--negative)',  bg: 'var(--negative-bg)',    line: 'var(--negative-line)',  icon: 'alert-octagon'  },
};

/**
 * Logs rediseñado:
 *  - Chips de filtro con dot+label+count
 *  - Tabla con timestamp en mono muted, mensaje en ink, ícono por nivel
 *  - Botón de limpiar como ghost con confirm() preservado
 */
export const Logs = () => {
  const [search, setSearch] = useState('');
  const [nivel, setNivel] = useState<Nivel>('all');
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getLogs(500);
      setLogs(data);
    } catch (e) {
      console.error('Error cargando logs:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const handleClear = async () => {
    if (!confirm('¿Borrar todos los logs? Esta acción no se puede deshacer.')) return;
    await clearLogs();
    await refresh();
  };

  const rows = useMemo(() => {
    return logs
      .filter((l) => nivel === 'all' || l.nivel === nivel)
      .filter((l) => !search || l.mensaje.toLowerCase().includes(search.toLowerCase()));
  }, [logs, search, nivel]);

  const counts = logs.reduce(
    (acc, l) => ({ ...acc, [l.nivel]: (acc[l.nivel] || 0) + 1 }),
    {} as Record<string, number>
  );

  return (
    <div>
      <PageHeader
        eyebrow="Auditoría"
        title="Logs del sistema"
        subtitle={`${logs.length} entradas · ${counts.error || 0} errores · ${counts.warn || 0} warnings`}
        breadcrumb="Logs"
        actions={
          <button onClick={handleClear} className="vc-btn-ghost">
            <Icon name="trash-2" size={13} /> Limpiar logs
          </button>
        }
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <div className="flex flex-col" style={{ gap: 14 }}>
          {/* Filtros + búsqueda */}
          <div className="flex items-center flex-wrap" style={{ gap: 8 }}>
            <FilterChip
              active={nivel === 'all'} onClick={() => setNivel('all')}
              label="Todos" count={logs.length} color="var(--muted)"
            />
            <FilterChip
              active={nivel === 'info'} onClick={() => setNivel('info')}
              label="Info" count={counts.info || 0} color="var(--brand)"
            />
            <FilterChip
              active={nivel === 'warn'} onClick={() => setNivel('warn')}
              label="Warnings" count={counts.warn || 0} color="var(--attention)"
            />
            <FilterChip
              active={nivel === 'error'} onClick={() => setNivel('error')}
              label="Errores" count={counts.error || 0} color="var(--negative)"
            />
            <div style={{ marginLeft: 'auto' }}>
              <div
                className="flex items-center"
                style={{
                  width: 280, height: 34, padding: '0 12px',
                  background: 'var(--surface)',
                  border: '1px solid var(--line)',
                  borderRadius: 'var(--r)',
                }}
              >
                <Icon name="search" size={14} style={{ color: 'var(--muted)', marginRight: 8, flexShrink: 0 }} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar en mensajes…"
                  style={{
                    border: 'none', outline: 'none', background: 'transparent',
                    flex: 1, fontSize: 13, color: 'var(--ink)',
                    fontFamily: 'var(--font-sans)', minWidth: 0,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Tabla densa */}
          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              borderRadius: 14,
              boxShadow: 'var(--shadow-card)',
              overflow: 'hidden',
            }}
          >
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full" style={{ fontSize: 12.5, borderCollapse: 'separate', borderSpacing: 0 }}>
                <thead>
                  <tr>
                    <Th style={{ width: 48 }}> </Th>
                    <Th style={{ width: 180 }}>Fecha</Th>
                    <Th style={{ width: 200 }}>Función</Th>
                    <Th>Mensaje</Th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={4} className="text-center" style={{ padding: '40px 18px', color: 'var(--muted)', fontSize: 13 }}>
                        Cargando logs…
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="text-center" style={{ padding: '40px 18px', color: 'var(--muted)', fontSize: 13, fontStyle: 'italic' }}>
                        Sin logs que coincidan con el filtro actual.
                      </td>
                    </tr>
                  ) : rows.map((l, i) => {
                    const meta = l.nivel in NIVEL_META
                      ? NIVEL_META[l.nivel as Exclude<Nivel, 'all'>]
                      : NIVEL_META.info;
                    return (
                      <tr
                        key={i}
                        style={{
                          transition: 'background 100ms ease',
                          animation: `vc-softIn .25s ${Math.min(i, 20) * 0.015}s cubic-bezier(0.16,1,0.3,1) both`,
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <td
                          style={{
                            padding: '10px 8px 10px 14px',
                            borderBottom: '1px solid var(--line-2)',
                            verticalAlign: 'middle',
                          }}
                        >
                          <span
                            className="flex items-center justify-center"
                            style={{
                              width: 24, height: 24, borderRadius: 6,
                              background: meta.bg, color: meta.color,
                              border: `1px solid ${meta.line}`,
                            }}
                          >
                            <Icon name={meta.icon} size={11} strokeWidth={2} />
                          </span>
                        </td>
                        <Td>
                          <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                            {formatFecha(l.fecha)}
                          </span>
                        </Td>
                        <Td>
                          <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-2)' }}>
                            {l.funcion || '—'}
                          </span>
                        </Td>
                        <Td>
                          <span style={{ color: 'var(--ink)' }}>{l.mensaje}</span>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const Th = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <th
    style={{
      textAlign: 'left',
      background: 'var(--surface-2)',
      color: 'var(--muted)',
      fontSize: 10.5, fontWeight: 600,
      textTransform: 'uppercase', letterSpacing: '0.08em',
      padding: '10px 12px',
      borderBottom: '1px solid var(--line)',
      whiteSpace: 'nowrap',
      ...style,
    }}
  >
    {children}
  </th>
);

const Td = ({ children }: { children: React.ReactNode }) => (
  <td
    style={{
      padding: '11px 12px',
      borderBottom: '1px solid var(--line-2)',
      whiteSpace: 'nowrap',
      verticalAlign: 'middle',
    }}
  >
    {children}
  </td>
);

const FilterChip = ({ active, onClick, label, count, color }: {
  active: boolean; onClick: () => void; label: string; count: number; color: string;
}) => (
  <button
    onClick={onClick}
    className="inline-flex items-center"
    style={{
      gap: 6,
      height: 30,
      padding: '0 12px',
      border: `1px solid ${active ? color : 'var(--line)'}`,
      borderRadius: 99,
      background: 'var(--surface)',
      fontSize: 12, fontWeight: 500,
      color: active ? color : 'var(--ink-2)',
      cursor: 'pointer',
      boxShadow: active ? `0 0 0 3px ${color === 'var(--muted)' ? 'rgba(108,115,132,0.10)' : color}1a` : 'none',
      fontFamily: 'var(--font-sans)',
      transition: 'all 100ms ease',
    }}
  >
    <span style={{ width: 6, height: 6, borderRadius: 99, background: color }} />
    <span>{label}</span>
    <span
      className="tabular"
      style={{
        fontSize: 11, fontWeight: 600, marginLeft: 2,
        color: active ? color : 'var(--muted)',
      }}
    >
      {count}
    </span>
  </button>
);
