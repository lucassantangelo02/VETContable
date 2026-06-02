import { useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { useLiveData } from '../store/liveData';
import { fmtAR } from '../lib/format';
import { FilterRow, SearchField, SelectField } from './Resumen';

/**
 * Comprobantes rediseñado:
 *  - Mismo estilo de tabla que Resumen: header muted, aging como número
 *  - Filtros como el resto de la app
 */
export const Comprobantes = () => {
  const [search, setSearch] = useState('');
  const [filtroViajante, setFiltroViajante] = useState('');
  const [filtroAging, setFiltroAging] = useState<'all' | 'm6' | 'm9'>('all');
  const veterinarios = useLiveData((s) => s.veterinarios);

  const viajantes = useMemo(
    () => Array.from(new Set(veterinarios.map((v) => v.viajante).filter(Boolean) as string[])).sort(),
    [veterinarios]
  );

  const rows = useMemo(() => {
    return veterinarios
      .filter((v) => (v.deuda_total || 0) > 0)
      .filter((v) => !search || v.nombre.toLowerCase().includes(search.toLowerCase()))
      .filter((v) => !filtroViajante || v.viajante === filtroViajante)
      .filter((v) => {
        if (filtroAging === 'm6') return (v.aging_m6 || 0) > 0 || (v.aging_m9 || 0) > 0;
        if (filtroAging === 'm9') return (v.aging_m9 || 0) > 0;
        return true;
      });
  }, [veterinarios, search, filtroViajante, filtroAging]);

  return (
    <div>
      <PageHeader
        eyebrow="Resúmenes procesados"
        title="Comprobantes"
        subtitle="Detalle consolidado de facturas, débitos y notas de crédito"
        breadcrumb="Comprobantes"
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <div className="flex flex-col" style={{ gap: 14 }}>
          <FilterRow count={rows.length}>
            <SearchField value={search} onChange={setSearch} />
            <SelectField value={filtroViajante} onChange={setFiltroViajante}>
              <option value="">Todos los viajantes</option>
              {viajantes.map((v) => <option key={v} value={v}>{v}</option>)}
            </SelectField>
            <SelectField
              value={filtroAging}
              onChange={(v) => setFiltroAging(v as 'all' | 'm6' | 'm9')}
            >
              <option value="all">Toda la antigüedad</option>
              <option value="m6">Sólo &gt;6 meses</option>
              <option value="m9">Sólo &gt;9 meses</option>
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
            <div className="overflow-x-auto scroll-thin">
              <table
                className="w-full tabular"
                style={{
                  fontSize: 12.5,
                  borderCollapse: 'separate',
                  borderSpacing: 0,
                  // Mismo criterio que Resumen: aging columns con ancho suficiente
                  // para el peor monto real de la app (~$30M), nombres más
                  // angostos porque pueden romper a varias líneas.
                  tableLayout: 'fixed',
                  width: '100%',
                  minWidth: 990,
                }}
              >
                <colgroup>
                  <col style={{ width: 78 }} />   {/* Viajante */}
                  <col style={{ width: 132 }} />  {/* Veterinario */}
                  <col style={{ width: 115 }} /> {/* Total general */}
                  <col style={{ width: 105 }} /> {/* Facturado */}
                  <col style={{ width: 110 }} /> {/* Sin factura */}
                  <col style={{ width: 115 }} />   {/* Al día */}
                  <col style={{ width: 115 }} />   {/* {'>'}3M */}
                  <col style={{ width: 115 }} />   {/* {'>'}6M */}
                  <col style={{ width: 115 }} />   {/* {'>'}9M */}
                </colgroup>
                <thead>
                  <tr>
                    <Th>Viajante</Th>
                    <Th>Veterinario</Th>
                    <Th align="right">Total general</Th>
                    <Th align="right">Facturado</Th>
                    <Th align="right">Sin factura</Th>
                    <Th align="right">Al día</Th>
                    <Th align="right">{'>'}3M</Th>
                    <Th align="right">{'>'}6M</Th>
                    <Th align="right">{'>'}9M</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="text-center"
                        style={{
                          padding: '40px 18px', color: 'var(--muted)',
                          fontSize: 13, fontStyle: 'italic',
                        }}
                      >
                        Sin comprobantes que coincidan con los filtros.
                      </td>
                    </tr>
                  ) : rows.map((v) => (
                    <tr
                      key={v.id}
                      style={{ transition: 'background 100ms ease' }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <Td wrap>{v.viajante || '—'}</Td>
                      <Td wrap>
                        <span style={{ color: 'var(--ink)', fontWeight: 500 }}>{v.nombre}</span>
                      </Td>
                      <Td align="right">
                        <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(v.deuda_total || 0)}</span>
                      </Td>
                      <Td align="right">{fmtAR(v.facturado || 0)}</Td>
                      <Td align="right">{fmtAR(v.sin_factura || 0)}</Td>
                      <AgingCell value={v.aging_al_dia || 0} color="var(--positive)" />
                      <AgingCell value={v.aging_m3    || 0} color="var(--aging-3m)" />
                      <AgingCell value={v.aging_m6    || 0} color="var(--aging-6m)" />
                      <AgingCell value={v.aging_m9    || 0} color="var(--negative)" />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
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
      padding: '10px 6px',
      borderBottom: '1px solid var(--line)',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </th>
);

const Td = ({
  children, align = 'left', wrap = false,
}: {
  children: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  /**
   * Si true, permite que el contenido se rompa a 2+ líneas. El ancho real
   * lo determina el <colgroup> de la tabla; esto sólo libera el whiteSpace.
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

const AgingCell = ({ value, color }: { value: number; color: string }) => (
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
