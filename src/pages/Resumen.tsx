import { useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { PrintHeader } from '../components/PrintHeader';
import { useLiveData } from '../store/liveData';
import { VetRow } from '../lib/repository';
import { fmtAR } from '../lib/format';
import { printPdf } from '../lib/print';

type AgingBucket = 'alDia' | 'm3' | 'm6' | 'm9';

const AGING_DEFS: Array<{
  key: AgingBucket; label: string; color: string;
}> = [
  { key: 'alDia', label: 'Al día',    color: 'var(--positive)' },
  { key: 'm3',    label: '> 3 meses', color: 'var(--aging-3m)' },
  { key: 'm6',    label: '> 6 meses', color: 'var(--aging-6m)' },
  { key: 'm9',    label: '> 9 meses', color: 'var(--negative)' },
];

const BUCKET_TO_COL: Record<AgingBucket, keyof VetRow> = {
  alDia: 'aging_al_dia',
  m3: 'aging_m3',
  m6: 'aging_m6',
  m9: 'aging_m9',
};

/**
 * Resumen rediseñado:
 *  - Header de tabla en gris muted, no azul marino sólido
 *  - Sin celdas pintadas de pastel: aging es un número con color de texto
 *  - Filtros de antigüedad como chips con conteo
 */
export const Resumen = () => {
  const [search, setSearch] = useState('');
  const [filtroViajante, setFiltroViajante] = useState('');
  const [soloMorosos, setSoloMorosos] = useState(false);
  const [agingFilters, setAgingFilters] = useState<Set<AgingBucket>>(new Set());

  const veterinarios = useLiveData((s) => s.veterinarios);

  const viajantes = useMemo(
    () => Array.from(new Set(veterinarios.map((v) => v.viajante).filter(Boolean) as string[])).sort(),
    [veterinarios]
  );

  const toggleAging = (b: AgingBucket) => {
    setAgingFilters((prev) => {
      const next = new Set(prev);
      if (next.has(b)) next.delete(b);
      else next.add(b);
      return next;
    });
  };

  const rows = useMemo(() => {
    return veterinarios.filter((v) => {
      if (search && !v.nombre.toLowerCase().includes(search.toLowerCase())) return false;
      if (filtroViajante && v.viajante !== filtroViajante) return false;
      if (soloMorosos && v.moroso !== 1) return false;
      if (agingFilters.size > 0) {
        const tieneMontoEnFiltro = [...agingFilters].some((b) => {
          const col = BUCKET_TO_COL[b];
          return ((v[col] as number | null) || 0) > 0.01;
        });
        if (!tieneMontoEnFiltro) return false;
      }
      return true;
    });
  }, [veterinarios, search, filtroViajante, soloMorosos, agingFilters]);

  const normales = rows.filter((r) => r.moroso !== 1);
  const morosos  = rows.filter((r) => r.moroso === 1);

  const counts = useMemo(() => {
    const c: Record<AgingBucket, number> = { alDia: 0, m3: 0, m6: 0, m9: 0 };
    veterinarios.forEach((v) => {
      AGING_DEFS.forEach(({ key }) => {
        const col = BUCKET_TO_COL[key];
        if (((v[col] as number | null) || 0) > 0.01) c[key]++;
      });
    });
    return c;
  }, [veterinarios]);

  return (
    <div>
      <PageHeader
        eyebrow="Cruce final"
        title="Resumen"
        subtitle="Veterinarios × Comprobantes × Cobranzas"
        breadcrumb="Resumen"
        actions={
          <button
            onClick={() =>
              printPdf({
                title: 'Resumen general',
                subtitle: `${rows.length} veterinario${rows.length === 1 ? '' : 's'} · cruce veterinarios × comprobantes × cobranzas`,
                orientation: 'landscape',
                // 80%: con la tabla completa (incluida la columna ">9 meses")
                // a 100% se cortaba el borde derecho. Achicar la escala la mete
                // entera en la hoja.
                scale: 0.8,
              })
            }
            className="vc-btn-primary"
          >
            <Icon name="file-down" size={13} /> Exportar PDF
          </button>
        }
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <PrintHeader title="Resumen general" subtitle={`${rows.length} veterinario${rows.length === 1 ? '' : 's'}`} />

        <div className="flex flex-col" style={{ gap: 14 }}>
          {/* Filtros generales */}
          <FilterRow count={rows.length}>
            <SearchField value={search} onChange={setSearch} />
            <SelectField value={filtroViajante} onChange={setFiltroViajante}>
              <option value="">Todos los viajantes</option>
              {viajantes.map((v) => <option key={v} value={v}>{v}</option>)}
            </SelectField>
            <button
              onClick={() => setSoloMorosos(!soloMorosos)}
              className={soloMorosos ? 'vc-btn-primary' : 'vc-btn-ghost'}
            >
              {soloMorosos && <Icon name="check" size={12} strokeWidth={2.5} />}
              Sólo morosos
            </button>
          </FilterRow>

          {/* Filtros de aging — chips coloreados */}
          <div className="flex items-center flex-wrap" style={{ gap: 8 }}>
            <span className="uppercase-meta" style={{ marginRight: 4 }}>Antigüedad</span>
            {AGING_DEFS.map(({ key, label, color }) => {
              const active = agingFilters.has(key);
              return (
                <button
                  key={key}
                  onClick={() => toggleAging(key)}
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
                    boxShadow: active ? `0 0 0 3px ${color}1a` : 'none',
                    transition: 'all 100ms ease',
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: 99, background: color }} />
                  {label}
                  <span
                    className="tabular"
                    style={{
                      fontSize: 11, fontWeight: 600, marginLeft: 2,
                      color: active ? color : 'var(--muted)',
                    }}
                  >
                    {counts[key]}
                  </span>
                </button>
              );
            })}
            {agingFilters.size > 0 && (
              <button
                onClick={() => setAgingFilters(new Set())}
                style={{
                  height: 30, padding: '0 10px',
                  background: 'transparent', border: 'none',
                  color: 'var(--muted)', fontSize: 12, cursor: 'pointer',
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  fontFamily: 'var(--font-sans)',
                }}
              >
                <Icon name="x" size={12} /> limpiar
              </button>
            )}
          </div>

          {/* Tabla */}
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
              <table
                className="w-full tabular"
                style={{
                  fontSize: 12.5,
                  borderCollapse: 'separate',
                  borderSpacing: 0,
                  // Anchos calibrados con los montos máximos reales de la app:
                  //   - aging_m9 individual llega a ~$30M ($30.810.908,11 ≈ 89px texto)
                  //   - deuda_total individual llega a ~$15M (~84px texto)
                  // Con padding interno 6+6=12, celda aging 115px = 103px útiles,
                  // ~14px de holgura sobre el peor caso → seguro contra superposición.
                  // Las columnas de nombres se reducen porque el texto se rompe a
                  // varias líneas si hace falta, los montos no pueden.
                  // minWidth queda en 1220px: si el viewport es más angosto,
                  // aparece scroll horizontal en vez de comprimir las columnas.
                  tableLayout: 'fixed',
                  width: '100%',
                  minWidth: 1220,
                }}
              >
                <colgroup>
                  <col style={{ width: 78 }} />   {/* Viajante (puede romper 2 líneas) */}
                  <col style={{ width: 132 }} />  {/* Veterinario (puede romper 2-3 líneas) */}
                  <col style={{ width: 115 }} /> {/* Deuda total */}
                  <col style={{ width: 105 }} /> {/* Facturado */}
                  <col style={{ width: 110 }} /> {/* Sin factura */}
                  <col style={{ width: 115 }} /> {/* Pagos cobrados */}
                  <col style={{ width: 105 }} /> {/* Diferencia */}
                  <col style={{ width: 115 }} />  {/* Al día */}
                  <col style={{ width: 115 }} />  {/* {'>'}3M */}
                  <col style={{ width: 115 }} />  {/* {'>'}6M */}
                  <col style={{ width: 115 }} />  {/* {'>'}9M */}
                </colgroup>
                <thead>
                  <tr>
                    <Th>Viajante</Th>
                    <Th>Veterinario</Th>
                    <Th align="right">Deuda total</Th>
                    <Th align="right">Facturado</Th>
                    <Th align="right">Sin factura</Th>
                    <Th align="right">Pagos cobrados</Th>
                    <Th align="right">Diferencia</Th>
                    <Th align="right">Al día</Th>
                    <Th align="right">{'>'}3M</Th>
                    <Th align="right">{'>'}6M</Th>
                    <Th align="right">{'>'}9M</Th>
                  </tr>
                </thead>
                <tbody>
                  {normales.map((r) => <ResumenRow key={r.id} v={r} />)}
                  {morosos.length > 0 && (
                    <tr>
                      <td
                        colSpan={11}
                        style={{
                          padding: '8px 18px',
                          background: 'var(--negative-bg)',
                          color: 'var(--negative)',
                          fontSize: 11, fontWeight: 600,
                          textTransform: 'uppercase', letterSpacing: '0.08em',
                          borderTop: '1px solid var(--negative-line)',
                          borderBottom: '1px solid var(--negative-line)',
                        }}
                      >
                        <span className="inline-flex items-center" style={{ gap: 8 }}>
                          <Icon name="alert-triangle" size={12} strokeWidth={2} />
                          Morosos · {morosos.length}
                        </span>
                      </td>
                    </tr>
                  )}
                  {morosos.map((r) => <ResumenRow key={r.id} v={r} moroso />)}
                  {rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={11}
                        className="text-center"
                        style={{
                          padding: '40px 18px', color: 'var(--muted)',
                          fontSize: 13, fontStyle: 'italic',
                        }}
                      >
                        Ningún veterinario coincide con los filtros actuales.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ───── Subcomponentes ───── */

export const FilterRow = ({ children, count }: { children: React.ReactNode; count?: number }) => (
  <div className="flex items-center flex-wrap" style={{ gap: 10 }}>
    <div className="flex items-center flex-wrap flex-1 min-w-0" style={{ gap: 8 }}>
      {children}
    </div>
    {count != null && (
      <div
        style={{
          fontSize: 11.5, color: 'var(--muted)',
          marginLeft: 'auto', whiteSpace: 'nowrap',
        }}
      >
        <span className="tabular" style={{ color: 'var(--ink)', fontWeight: 600 }}>{count}</span> resultados
      </div>
    )}
  </div>
);

export const SearchField = ({
  value, onChange, placeholder = 'Buscar veterinario…', width = 260,
}: { value: string; onChange: (v: string) => void; placeholder?: string; width?: number }) => (
  <div
    className="flex items-center"
    style={{
      width, height: 34, padding: '0 12px',
      background: 'var(--surface)',
      border: '1px solid var(--line)',
      borderRadius: 'var(--r)',
      transition: 'border-color 120ms ease, box-shadow 120ms ease',
    }}
  >
    <Icon name="search" size={14} style={{ color: 'var(--muted)', marginRight: 8, flexShrink: 0 }} />
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      style={{
        border: 'none', outline: 'none', background: 'transparent',
        flex: 1, fontSize: 13, color: 'var(--ink)',
        fontFamily: 'var(--font-sans)', minWidth: 0,
      }}
    />
  </div>
);

export const SelectField = ({
  value, onChange, children,
}: { value: string; onChange: (v: string) => void; children: React.ReactNode }) => (
  <select
    value={value}
    onChange={(e) => onChange(e.target.value)}
    style={{
      height: 34,
      padding: '0 28px 0 10px',
      border: '1px solid var(--line)',
      borderRadius: 'var(--r)',
      background: `var(--surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%236C7384' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E") no-repeat right 10px center`,
      backgroundSize: '10px 10px',
      fontSize: 13, color: 'var(--ink)',
      fontFamily: 'var(--font-sans)',
      appearance: 'none',
      cursor: 'pointer',
    }}
  >
    {children}
  </select>
);

const Th = ({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'right' | 'center' }) => (
  <th
    style={{
      textAlign: align,
      background: 'var(--surface-2)',
      color: 'var(--muted)',
      fontSize: 10.5, fontWeight: 600,
      textTransform: 'uppercase', letterSpacing: '0.08em',
      padding: '10px 6px',
      borderBottom: '1px solid var(--line)',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </th>
);

const ResumenRow = ({ v, moroso }: { v: VetRow; moroso?: boolean }) => {
  const dif = v.diferencia || 0;
  // Convención: diferencia > 0 = el veterinario debe (saldo en contra), rojo.
  //             diferencia < 0 = el veterinario pagó de más (saldo a favor), verde.
  //             diferencia == 0 (con tolerancia para flotantes) = saldado total, verde.
  // El umbral de 0.01 evita marcar como "deuda" diferencias residuales por redondeo.
  const isSaldado    = Math.abs(dif) < 0.01;
  const isAFavor     = dif <= -0.01;
  const isEnContra   = dif > 0.01;
  let difColor: string;
  let difLabel: string;
  if (isEnContra) {
    difColor = 'var(--negative)';
    difLabel = fmtAR(dif);
  } else if (isAFavor) {
    difColor = 'var(--positive)';
    // Mostramos el monto a favor en positivo, prefijado con "+" para que se
    // lea claro que es crédito del vet (no una deuda más).
    difLabel = `+${fmtAR(Math.abs(dif))}`;
  } else {
    difColor = 'var(--positive)';
    difLabel = fmtAR(0);
  }
  return (
    <tr style={{ transition: 'background 100ms ease' }}
        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}>
      <Td wrap>{v.viajante || '—'}</Td>
      <Td wrap>
        <span style={{ color: moroso ? 'var(--negative)' : 'var(--ink)', fontWeight: 500 }}>{v.nombre}</span>
      </Td>
      <Td align="right">
        <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(v.deuda_total || 0)}</span>
      </Td>
      <Td align="right">{fmtAR(v.facturado || 0)}</Td>
      <Td align="right">{fmtAR(v.sin_factura || 0)}</Td>
      <Td align="right">
        {/* Pagos cobrados en gris (no verde) para no chocar visualmente con
            la columna Diferencia que ya usa verde para saldo a favor / saldado. */}
        <span style={{ color: 'var(--muted)', fontWeight: 600 }}>{fmtAR(v.pagado || 0)}</span>
      </Td>
      <Td align="right">
        <span
          style={{ color: difColor, fontWeight: 600 }}
          title={
            isAFavor
              ? 'Saldo a favor del veterinario'
              : isSaldado
                ? 'Saldado'
                : 'Saldo en contra (debe)'
          }
        >
          {difLabel}
        </span>
      </Td>
      <AgingNum value={v.aging_al_dia || 0} color="var(--positive)" />
      <AgingNum value={v.aging_m3 || 0}     color="var(--aging-3m)" />
      <AgingNum value={v.aging_m6 || 0}     color="var(--aging-6m)" />
      <AgingNum value={v.aging_m9 || 0}     color="var(--negative)" />
    </tr>
  );
};

const Td = ({
  children, align = 'left', wrap = false,
}: {
  children: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  /**
   * Si true, permite que el contenido se rompa a 2+ líneas en lugar de
   * forzar nowrap. Se usa para las columnas Viajante y Veterinario:
   * el ancho real lo determina el <colgroup> de la tabla, esto sólo se
   * asegura de que el texto se rompa en vez de scrollear horizontal.
   */
  wrap?: boolean;
}) => (
  <td
    style={{
      textAlign: align,
      padding: '10px 6px',
      color: 'var(--ink-2)',
      borderBottom: '1px solid var(--line-2)',
      whiteSpace: wrap ? 'normal' : 'nowrap',
      verticalAlign: 'middle',
      lineHeight: wrap ? 1.3 : undefined,
      wordBreak: wrap ? 'break-word' : undefined,
      overflowWrap: wrap ? 'break-word' : undefined,
    }}
  >
    {children}
  </td>
);

const AgingNum = ({ value, color }: { value: number; color: string }) => (
  <td
    className="tabular"
    style={{
      textAlign: 'right',
      padding: '10px 6px',
      borderBottom: '1px solid var(--line-2)',
      whiteSpace: 'nowrap',
      verticalAlign: 'middle',
    }}
  >
    {value > 0.01 ? (
      <span style={{ color, fontWeight: 600 }}>{fmtAR(value)}</span>
    ) : (
      <span style={{ color: 'var(--faded)' }}>—</span>
    )}
  </td>
);
