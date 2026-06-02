import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { AlertaDesconocidos } from '../components/AlertaDesconocidos';
import { AgregarPagoManualModal } from '../modals/AgregarPagoManual';
import { useLiveData } from '../store/liveData';
import { fmtAR } from '../lib/format';
import { FilterRow, SearchField, SelectField } from './Resumen';

/**
 * Cobranzas rediseñado:
 *  - Banner de "sin match" arriba (no la fila entera roja)
 *  - Desconocidos arriba de la tabla con bg sutil, no rojo chillón
 *  - Tabla con header neutro y total general en una fila final muted
 */
export const Cobranzas = () => {
  const [search, setSearch] = useState('');
  const [filtroViajante, setFiltroViajante] = useState('');
  const [pagoOpen, setPagoOpen] = useState(false);
  const navigate = useNavigate();
  const desconocidosLive = useLiveData((s) => s.desconocidos);
  const veterinariosLive = useLiveData((s) => s.veterinarios);
  const vetIdsConPagoManual = useLiveData((s) => s.vetIdsConPagoManual);
  const refreshLive = useLiveData((s) => s.refresh);

  const idsManual = useMemo(() => new Set(vetIdsConPagoManual), [vetIdsConPagoManual]);

  const viajantes = useMemo(
    () => Array.from(new Set(veterinariosLive.map((v) => v.viajante).filter(Boolean) as string[])).sort(),
    [veterinariosLive]
  );

  type Row = { viajante: string; nombre: string; pagado: number; desconocido: boolean; manual: boolean };
  const allRows: Row[] = useMemo(() => {
    const conocidos: Row[] = veterinariosLive
      .filter((v) => (v.pagado || 0) > 0)
      .map((v) => ({
        viajante: v.viajante || 'SIN VIAJANTE',
        nombre: v.nombre,
        pagado: v.pagado || 0,
        desconocido: false,
        manual: idsManual.has(v.id),
      }));
    const desconocidos: Row[] = desconocidosLive
      .filter((d) => d.pagado > 0)
      .map((d) => ({ viajante: 'DESCONOCIDO', nombre: d.nombre, pagado: d.pagado, desconocido: true, manual: false }));
    return [...conocidos, ...desconocidos];
  }, [veterinariosLive, desconocidosLive, idsManual]);

  const rows = useMemo(() => {
    return allRows
      .filter((v) => !search || v.nombre.toLowerCase().includes(search.toLowerCase()))
      .filter((v) => !filtroViajante || v.viajante === filtroViajante);
  }, [allRows, search, filtroViajante]);

  // ordenar: desconocidos primero
  const sorted = [...rows].sort((a, b) => {
    if (a.desconocido !== b.desconocido) return a.desconocido ? -1 : 1;
    return 0;
  });

  const total = sorted.reduce((s, r) => s + r.pagado, 0);

  return (
    <div>
      <PageHeader
        eyebrow="Pagos cobrados"
        title="Cobranzas"
        subtitle="Pagos consolidados por veterinario"
        breadcrumb="Cobranzas"
        actions={
          <button onClick={() => setPagoOpen(true)} className="vc-btn-primary">
            <Icon name="plus" size={13} strokeWidth={2.4} /> Agregar pago manual
          </button>
        }
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <div className="flex flex-col" style={{ gap: 14 }}>
          <AlertaDesconocidos expanded onClick={() => navigate('/maestro')} />

          <FilterRow count={sorted.length}>
            <SearchField value={search} onChange={setSearch} />
            <SelectField value={filtroViajante} onChange={setFiltroViajante}>
              <option value="">Todos los viajantes</option>
              <option value="DESCONOCIDO">⚠ Sólo desconocidos</option>
              {viajantes.map((v) => <option key={v} value={v}>{v}</option>)}
            </SelectField>
          </FilterRow>

          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              borderRadius: 14,
              boxShadow: 'var(--shadow-card)',
              overflow: 'hidden',
            }}
          >
            <table className="w-full tabular" style={{ fontSize: 12.5, borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  <Th>Viajante</Th>
                  <Th>Veterinario</Th>
                  <Th align="right">Total pagado</Th>
                  <Th align="center">Estado</Th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((v) => (
                  <tr
                    key={v.nombre}
                    style={{ transition: 'background 100ms ease' }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <Td>
                      {v.desconocido ? (
                        <span
                          style={{
                            color: 'var(--negative)', fontWeight: 600, fontSize: 11.5,
                            textTransform: 'uppercase', letterSpacing: '0.04em',
                          }}
                        >
                          {v.viajante}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--ink-2)' }}>{v.viajante}</span>
                      )}
                    </Td>
                    <Td>
                      <span style={{ color: v.desconocido ? 'var(--negative)' : 'var(--ink)', fontWeight: 500 }}>
                        {v.nombre}
                      </span>
                    </Td>
                    <Td align="right">
                      <span style={{ color: v.desconocido ? 'var(--negative)' : 'var(--positive)', fontWeight: 600 }}>
                        {fmtAR(v.pagado)}
                      </span>
                    </Td>
                    <Td align="center">
                      {v.desconocido ? (
                        <span
                          className="inline-flex items-center"
                          style={{
                            gap: 4, fontSize: 10.5, fontWeight: 600,
                            background: 'var(--negative-bg)',
                            color: 'var(--negative)',
                            border: '1px solid var(--negative-line)',
                            padding: '2px 7px', borderRadius: 4,
                          }}
                        >
                          <Icon name="alert-triangle" size={10} strokeWidth={2.2} />
                          sin match
                        </span>
                      ) : v.manual ? (
                        <span
                          className="inline-flex items-center"
                          title="Incluye al menos un pago cargado manualmente"
                          style={{
                            gap: 4, fontSize: 10.5, fontWeight: 600,
                            background: 'var(--brand-soft)',
                            color: 'var(--brand)',
                            border: '1px solid var(--brand-line)',
                            padding: '2px 7px', borderRadius: 4,
                          }}
                        >
                          <Icon name="hand-coins" size={10} strokeWidth={2.2} />
                          manual
                        </span>
                      ) : (
                        <span style={{ color: 'var(--faded)' }}>—</span>
                      )}
                    </Td>
                  </tr>
                ))}
                <tr>
                  <td
                    colSpan={2}
                    style={{
                      padding: '14px 18px',
                      fontWeight: 600, color: 'var(--ink)',
                      background: 'var(--surface-2)',
                      textTransform: 'uppercase', fontSize: 11, letterSpacing: '0.08em',
                      borderTop: '1px solid var(--line)',
                    }}
                  >
                    Total general
                  </td>
                  <td
                    style={{
                      padding: '14px 12px', textAlign: 'right',
                      background: 'var(--surface-2)',
                      borderTop: '1px solid var(--line)',
                    }}
                  >
                    <span className="tabular" style={{ color: 'var(--ink)', fontWeight: 700, fontSize: 14 }}>
                      {fmtAR(total)}
                    </span>
                  </td>
                  <td style={{ background: 'var(--surface-2)', borderTop: '1px solid var(--line)' }}></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <AgregarPagoManualModal
        open={pagoOpen}
        onClose={() => setPagoOpen(false)}
        veterinarios={veterinariosLive}
        onSaved={refreshLive}
      />
    </div>
  );
};

const Th = ({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'right' | 'center' }) => (
  <th
    style={{
      textAlign: align,
      background: 'var(--surface-2)',
      color: 'var(--muted)',
      fontSize: 10.5, fontWeight: 600,
      textTransform: 'uppercase', letterSpacing: '0.08em',
      padding: '10px 12px',
      borderBottom: '1px solid var(--line)',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </th>
);

const Td = ({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'right' | 'center' }) => (
  <td
    style={{
      textAlign: align,
      padding: '11px 12px',
      color: 'var(--ink-2)',
      borderBottom: '1px solid var(--line-2)',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </td>
);
