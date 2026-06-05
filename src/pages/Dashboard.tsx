import { useMemo } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { PrintHeader } from '../components/PrintHeader';
import { useLiveData } from '../store/liveData';
import { TotalesLocalidadRow } from '../lib/repository';
import { fmtAR, fmtPct, useCountUp } from '../lib/format';
import { printPdf } from '../lib/print';

/**
 * Dashboard rediseñado:
 *  - KPIs sin la barrita de color arriba
 *  - Aging breakdown sin pintar celdas, con stacked bar arriba
 *  - Semáforo por viajante: chips + barra, no porcentaje gigante
 *  - Top deudores: barra horizontal + número, sin gradient azul
 */
export const Dashboard = () => {
  const kpis = useLiveData((s) => s.kpis);
  const aging = useLiveData((s) => s.aging);
  const totalesViajante = useLiveData((s) => s.totalesViajante);
  const totalesLocalidad = useLiveData((s) => s.totalesLocalidad);
  const veterinarios = useLiveData((s) => s.veterinarios);

  const eff = kpis.efectividad * 100;

  const topDeudores = useMemo(() => {
    return [...veterinarios]
      .filter((v) => !v.moroso && (v.diferencia || 0) > 0)
      .sort((a, b) => (b.diferencia || 0) - (a.diferencia || 0))
      .slice(0, 8);
  }, [veterinarios]);

  const maxDiferencia = topDeudores[0]?.diferencia || 0;
  const maxAging = Math.max(aging.alDia, aging.m3, aging.m6, aging.m9, 1);

  return (
    <div>
      <PageHeader
        eyebrow="Indicadores"
        title="Dashboard"
        subtitle="Estado consolidado de cobranzas"
        breadcrumb="Dashboard"
        actions={
          <button
            onClick={() =>
              printPdf({
                title: 'Dashboard ejecutivo',
                subtitle: `Estado consolidado · efectividad ${fmtPct(eff, 1)}`,
                orientation: 'portrait',
              })
            }
            className="vc-btn-primary"
          >
            <Icon name="file-down" size={13} /> Exportar PDF
          </button>
        }
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <PrintHeader title="Dashboard ejecutivo" subtitle={`Efectividad ${fmtPct(eff, 1)}`} />

        <div className="flex flex-col" style={{ gap: 16 }}>
          {/* KPIs */}
          <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
            <KPIBlock label="Deuda total"      value={kpis.deudaTotal}      tone="neutral" />
            <KPIBlockCobrado value={kpis.totalCobrado} imputado={kpis.cobradoImputado} sinAsignar={kpis.cobradoSinAsignar} />
            <KPIBlock label="Saldo pendiente"  value={kpis.saldoPendiente}  tone="negative" />
            <KPIBlock label="Efectividad"      value={eff}                  tone="brand" suffix="%" decimals={1}
              sub={`Sobre ${fmtAR(kpis.deudaTotal)} de deuda`}
            />
          </div>

          {/* Progreso global */}
          <Card>
            <div className="flex items-center justify-between" style={{ padding: '14px 20px 6px' }}>
              <div>
                <div className="uppercase-meta">Progreso global de cobro</div>
                <div style={{ fontSize: 14, color: 'var(--ink-2)', marginTop: 2 }}>
                  Estado consolidado del período
                </div>
              </div>
              <div className="tabular" style={{ fontSize: 28, fontWeight: 600, color: 'var(--ink)', letterSpacing: '-0.02em' }}>
                {fmtPct(eff, 1)}
              </div>
            </div>
            <div style={{ padding: '12px 20px 18px' }}>
              <Bar value={eff} max={100} color="var(--positive)" height={8} />
            </div>
          </Card>

          {/* Aging + Semáforo viajante */}
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <Card title="Antigüedad de la deuda" eyebrow="Composición">
              <div style={{ padding: '14px 18px 6px' }}>
                <AgingStack aging={aging} />
              </div>
              <div style={{ padding: '0 6px 12px' }}>
                <AgingRow label="Al día"    value={aging.alDia} max={maxAging} color="var(--positive)" />
                <AgingRow label="> 3 meses" value={aging.m3}    max={maxAging} color="var(--aging-3m)" />
                <AgingRow label="> 6 meses" value={aging.m6}    max={maxAging} color="var(--aging-6m)" />
                <AgingRow label="> 9 meses" value={aging.m9}    max={maxAging} color="var(--negative)" />
              </div>
            </Card>

            <Card title="Semáforo por viajante" eyebrow="Cobro">
              {totalesViajante.length === 0 ? (
                <Empty msg="Sin viajantes con deuda registrada" />
              ) : (
                <ul style={{ listStyle: 'none', margin: 0, padding: '6px 0 10px' }}>
                  {totalesViajante.slice(0, 8).map((v) => {
                    const pct = v.deuda > 0 ? (v.pagado / v.deuda) * 100 : 0;
                    const tone = pct >= 80 ? 'positive' : pct >= 50 ? 'attention' : 'negative';
                    const color = pct >= 80 ? 'var(--positive)' : pct >= 50 ? 'var(--attention)' : 'var(--negative)';
                    const bgC  = pct >= 80 ? 'var(--positive-bg)' : pct >= 50 ? 'var(--attention-bg)' : 'var(--negative-bg)';
                    const bdC  = pct >= 80 ? 'var(--positive-line)' : pct >= 50 ? 'var(--attention-line)' : 'var(--negative-line)';
                    return (
                      <li
                        key={v.nombre}
                        className="flex items-center"
                        style={{ padding: '8px 18px', gap: 14 }}
                      >
                        <span
                          className="truncate"
                          style={{ width: 100, fontSize: 12.5, color: 'var(--ink)', fontWeight: 500 }}
                        >
                          {v.nombre}
                        </span>
                        <span className="flex-1 min-w-0">
                          <Bar value={pct} max={100} color={color} height={6} />
                        </span>
                        <span
                          data-tone={tone}
                          className="tabular"
                          style={{
                            display: 'inline-flex', alignItems: 'center',
                            background: bgC, color, border: `1px solid ${bdC}`,
                            padding: '2px 7px', borderRadius: 4,
                            fontSize: 10.5, fontWeight: 600, lineHeight: 1.2,
                          }}
                        >
                          {pct.toFixed(0)}%
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>

          {/* Deuda por localidad: saldo agrupado por zona. */}
          <Card title="Deuda por localidad" eyebrow="Saldo por zona">
            {totalesLocalidad.length === 0 ? (
              <Empty msg="Completá la localidad de los veterinarios (en Datos → Veterinarios) para ver el desglose por zona." />
            ) : (
              <DeudaPorLocalidad filas={totalesLocalidad} />
            )}
          </Card>

          {/* Top deudores */}
          <Card title="Top 8 veterinarios con mayor saldo pendiente" eyebrow="Veterinarios no morosos">
            <div style={{ padding: '12px 18px 18px' }}>
              {topDeudores.length === 0 ? (
                <Empty msg="Sin deudas registradas" />
              ) : topDeudores.map((v) => {
                const dif = v.diferencia || 0;
                const pct = maxDiferencia > 0 ? (dif / maxDiferencia) * 100 : 0;
                return (
                  <div key={v.id} className="flex items-center" style={{ gap: 14, padding: '6px 0' }}>
                    <span
                      className="truncate"
                      style={{ width: 220, fontSize: 12.5, color: 'var(--ink)', fontWeight: 500 }}
                    >
                      {v.nombre}
                    </span>
                    <span className="flex-1 min-w-0">
                      <Bar value={pct} max={100} color="var(--ink)" height={8} bg="var(--surface-2)" />
                    </span>
                    <span
                      className="tabular"
                      style={{
                        width: 130, textAlign: 'right',
                        fontSize: 12.5, color: 'var(--ink)', fontWeight: 600,
                      }}
                    >
                      {fmtAR(dif)}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

/* ───── Subcomponentes ───── */

const Card = ({ title, eyebrow, children }: { title?: string; eyebrow?: string; children: React.ReactNode }) => (
  <section
    style={{
      background: 'var(--surface)',
      border: '1px solid var(--line)',
      borderRadius: 14,
      boxShadow: 'var(--shadow-card)',
      overflow: 'hidden',
    }}
  >
    {(title || eyebrow) && (
      <header
        className="flex items-start justify-between"
        style={{
          padding: '14px 18px',
          gap: 12,
          borderBottom: '1px solid var(--line-2)',
        }}
      >
        <div className="min-w-0">
          {eyebrow && <div className="uppercase-meta">{eyebrow}</div>}
          {title && (
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)', marginTop: 2 }}>{title}</div>
          )}
        </div>
      </header>
    )}
    <div>{children}</div>
  </section>
);

const KPIBlock = ({
  label, value, tone = 'neutral', sub, suffix, decimals = 0,
}: {
  label: string;
  value: number;
  tone?: 'neutral' | 'positive' | 'negative' | 'brand' | 'attention';
  sub?: React.ReactNode;
  suffix?: string;
  decimals?: number;
}) => {
  const animated = useCountUp(value, { duration: 800 });
  const accents: Record<string, string> = {
    neutral:   'var(--ink)',
    positive:  'var(--positive)',
    negative:  'var(--negative)',
    attention: 'var(--attention)',
    brand:     'var(--brand)',
  };
  const displayValue = suffix === '%' ? animated.toFixed(decimals) + '%' : fmtAR(animated);
  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 14,
        padding: '16px 18px',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="uppercase-meta">{label}</div>
      <div
        className="tabular"
        style={{
          fontSize: 26, fontWeight: 600,
          color: accents[tone], marginTop: 6,
          letterSpacing: '-0.02em', whiteSpace: 'nowrap',
        }}
      >
        {displayValue}
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6, lineHeight: 1.4, minHeight: 16 }}>
        {sub || ''}
      </div>
    </div>
  );
};

const KPIBlockCobrado = ({
  value, imputado, sinAsignar,
}: {
  value: number; imputado: number; sinAsignar: number;
}) => {
  const animated = useCountUp(value, { duration: 800 });
  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 14,
        padding: '16px 18px',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="uppercase-meta">Total cobrado</div>
      <div
        className="tabular"
        style={{
          fontSize: 26, fontWeight: 600,
          color: 'var(--positive)', marginTop: 6,
          letterSpacing: '-0.02em', whiteSpace: 'nowrap',
        }}
      >
        {fmtAR(animated)}
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6, lineHeight: 1.4 }}>
        <span style={{ color: 'var(--positive)', fontWeight: 600 }}>{fmtAR(imputado)}</span> imputado
        {sinAsignar > 0 && (
          <> · <span style={{ color: 'var(--attention)', fontWeight: 600 }}>{fmtAR(sinAsignar)}</span> sin asignar</>
        )}
      </div>
    </div>
  );
};

const Bar = ({
  value, max, color, height = 6, bg = 'var(--surface-3)',
}: {
  value: number; max: number; color: string; height?: number; bg?: string;
}) => {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div style={{ height, borderRadius: 99, background: bg, overflow: 'hidden' }}>
      <div
        style={{
          height: '100%', width: `${pct}%`, background: color,
          borderRadius: 99,
          animation: 'vc-drawBar .9s cubic-bezier(0.16,1,0.3,1) both',
          transformOrigin: 'left',
        }}
      />
    </div>
  );
};

const AgingStack = ({ aging }: { aging: { alDia: number; m3: number; m6: number; m9: number } }) => {
  const total = aging.alDia + aging.m3 + aging.m6 + aging.m9 || 1;
  const segs = [
    { value: aging.alDia, color: 'var(--positive)' },
    { value: aging.m3,    color: 'var(--aging-3m)' },
    { value: aging.m6,    color: 'var(--aging-6m)' },
    { value: aging.m9,    color: 'var(--negative)' },
  ];
  return (
    <div
      className="flex"
      style={{ height: 10, borderRadius: 99, overflow: 'hidden', background: 'var(--surface-3)' }}
    >
      {segs.map((s, i) => (
        <div
          key={i}
          style={{
            width: `${(s.value / total) * 100}%`,
            background: s.color,
            borderRight: i < segs.length - 1 ? '1px solid rgba(255,255,255,0.55)' : 'none',
          }}
        />
      ))}
    </div>
  );
};

const AgingRow = ({ label, value, max, color }: { label: string; value: number; max: number; color: string }) => (
  <div className="flex items-center" style={{ gap: 12, padding: '7px 12px' }}>
    <span style={{ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
    <span style={{ width: 90, fontSize: 12.5, color: 'var(--ink)', flexShrink: 0 }}>{label}</span>
    <span className="flex-1">
      <Bar value={value} max={max} color={color} height={5} />
    </span>
    <span
      className="tabular"
      style={{
        width: 130, textAlign: 'right',
        fontSize: 12.5, color: 'var(--ink-2)', fontWeight: 500,
      }}
    >
      {fmtAR(value)}
    </span>
  </div>
);

const DeudaPorLocalidad = ({ filas }: { filas: TotalesLocalidadRow[] }) => {
  const orden = [...filas].sort((a, b) => b.deuda - a.deuda);
  const max = orden[0]?.deuda || 1;
  const totalVets = orden.reduce((s, l) => s + l.vets, 0);
  const totalDeuda = orden.reduce((s, l) => s + l.deuda, 0);
  return (
    <div style={{ padding: "12px 18px 16px" }}>
      <div className="flex items-center" style={{ gap: 14, padding: "0 0 8px" }}>
        <span className="uppercase-meta flex-1">Localidad · {totalVets} vets</span>
        <span className="uppercase-meta" style={{ width: 130, textAlign: "right" }}>Deuda</span>
      </div>
      <div className="scroll-thin" style={{ maxHeight: 420, overflowY: "auto" }}>
        {orden.map((l) => (
          <div key={l.localidad} className="flex items-center" style={{ gap: 14, padding: "7px 0" }}>
            <span className="truncate" style={{ width: 150, fontSize: 12.5, color: "var(--ink)", fontWeight: 500 }} title={l.localidad + " · " + l.vets + " vet"}>
              {l.localidad}<span style={{ color: "var(--faded)", fontWeight: 400 }}> · {l.vets}</span>
            </span>
            <span className="flex-1 min-w-0">
              <Bar value={l.deuda} max={max} color="var(--ink)" height={8} bg="var(--surface-2)" />
            </span>
            <span className="tabular" style={{ width: 130, textAlign: "right", fontSize: 12.5, color: "var(--ink)", fontWeight: 600 }}>
              {fmtAR(l.deuda)}
            </span>
          </div>
        ))}
      </div>
      <div className="flex items-center" style={{ gap: 14, padding: "10px 0 0", marginTop: 6, borderTop: "1px solid var(--line-2)" }}>
        <span className="flex-1" style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>Total</span>
        <span className="tabular" style={{ width: 130, textAlign: "right", fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>{fmtAR(totalDeuda)}</span>
      </div>
    </div>
  );
};

const Empty = ({ msg }: { msg: string }) => (
  <div
    className="text-center"
    style={{ padding: '40px 18px', color: 'var(--muted)', fontSize: 13, fontStyle: 'italic' }}
  >
    {msg}
  </div>
);
