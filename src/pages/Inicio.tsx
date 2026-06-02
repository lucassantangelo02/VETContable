import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { AlertaDesconocidos } from '../components/AlertaDesconocidos';
import { useConfig } from '../store/config';
import { useLiveData } from '../store/liveData';
import { useHistorial, getSnapshot, variacion } from '../store/historial';
import { fmtAR, fmtPct, useCountUp } from '../lib/format';

/**
 * Inicio rediseñado:
 *  - Saludo discreto en una línea
 *  - KPIs grandes pero sobrios, sin la barrita de color arriba
 *  - Alerta funcional (cuando hay desconocidos)
 *  - Aging breakdown integrado al lado (no celdas pintadas)
 *  - Atajos al final, no como bloque protagonista
 */
export const Inicio = () => {
  const labName = useConfig((s) => s.labName);
  const userName = useConfig((s) => s.userName);
  const kpis = useLiveData((s) => s.kpis);
  const aging = useLiveData((s) => s.aging);
  const snapshots = useHistorial((s) => s.snapshots);
  const navigate = useNavigate();

  const date = new Date();
  const dayStr = date.toLocaleDateString('es-AR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  const hour = date.getHours();
  const greeting = hour < 13 ? 'Buen día' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';

  // Variaciones vs mes anterior, calculadas desde el historial real
  const now = new Date();
  const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const prevMonth = now.getMonth() === 0 ? 12 : now.getMonth();
  const prev = getSnapshot(snapshots, prevYear, prevMonth);
  const varDeuda   = prev ? variacion(kpis.deudaTotal, prev.deudaTotal) : null;
  const varCobrado = prev ? variacion(kpis.totalCobrado, prev.totalPagado) : null;
  const varSaldo   = prev ? variacion(kpis.saldoPendiente, prev.saldoPendiente) : null;

  return (
    <div>
      <PageHeader
        eyebrow="Inicio"
        title={`${cap(dayStr)}`}
        subtitle={labName}
        breadcrumb="Inicio"
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <div className="flex flex-col" style={{ gap: 20, maxWidth: 1280 }}>
          {/* Saludo discreto */}
          <div style={{ fontSize: 13.5, lineHeight: 1.45 }}>
            <span style={{ color: 'var(--ink)' }}>{greeting}, {userName}.</span>
            <span style={{ color: 'var(--muted)' }}> Resumen actualizado del sistema de cobranzas.</span>
          </div>

          <AlertaDesconocidos onClick={() => navigate('/cobranzas')} />

          {/* KPI row */}
          <section className="grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
            <KPICard
              label="Deuda total"
              value={kpis.deudaTotal}
              variation={varDeuda}
              deltaIsPositiveWhenLower
              sub="Veterinarios × Comprobantes"
            />
            <KPICardCobrado
              value={kpis.totalCobrado}
              imputado={kpis.cobradoImputado}
              sinAsignar={kpis.cobradoSinAsignar}
              variation={varCobrado}
            />
            <KPICard
              label="Saldo pendiente"
              value={kpis.saldoPendiente}
              variation={varSaldo}
              deltaIsPositiveWhenLower
              sub={`${fmtPct(kpis.efectividad * 100, 1)} de efectividad`}
            />
          </section>

          {/* Aging breakdown */}
          <section className="grid" style={{ gridTemplateColumns: '1fr', gap: 14 }}>
            <AgingCard aging={aging} />
          </section>

          {/* Próximas acciones */}
          <section
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              borderRadius: 14,
              boxShadow: 'var(--shadow-card)',
              overflow: 'hidden',
            }}
          >
            <div
              className="flex items-start justify-between"
              style={{ padding: '14px 18px 12px', gap: 12 }}
            >
              <div>
                <div className="uppercase-meta">Flujo de trabajo</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)', marginTop: 2 }}>
                  Tu próxima sincronización
                </div>
              </div>
            </div>
            <div
              className="grid"
              style={{
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 1,
                background: 'var(--line-2)',
                borderTop: '1px solid var(--line)',
              }}
            >
              {STEPS.map((s, i) => (
                <div
                  key={s.t}
                  className="flex items-start"
                  style={{
                    background: 'var(--surface)',
                    padding: '14px 18px',
                    gap: 10,
                    animation: `vc-fadeUp .3s ${i * 0.06}s cubic-bezier(0.16,1,0.3,1) both`,
                  }}
                >
                  <div
                    className="flex items-center justify-center shrink-0 tabular"
                    style={{
                      width: 22, height: 22, borderRadius: 6,
                      background: 'var(--surface-3)', color: 'var(--ink-2)',
                      border: '1px solid var(--line)',
                      fontSize: 11.5, fontWeight: 600,
                    }}
                  >
                    {i + 1}
                  </div>
                  <div className="min-w-0">
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)', lineHeight: 1.3 }}>
                      {s.t}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2, lineHeight: 1.4 }}>
                      {s.d}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

const STEPS = [
  { t: 'Cargá los veterinarios al sistema', d: 'Desde la sección Veterinarios, agregá la base inicial.' },
  { t: 'Subí los archivos a Drive', d: 'Resúmenes y cobranzas en sus carpetas correspondientes.' },
  { t: 'Sincronizá', d: 'El botón "Sincronizar" del sidebar procesa los archivos nuevos.' },
  { t: 'Revisá y exportá', d: 'Mirá el dashboard, los faltantes y generá los PDFs.' },
];

const KPICard = ({
  label, value, variation, deltaIsPositiveWhenLower, sub,
}: {
  label: string;
  value: number;
  variation: number | null;
  deltaIsPositiveWhenLower?: boolean;
  sub?: string;
}) => {
  const animated = useCountUp(value, { duration: 900 });
  const positive = variation === null
    ? false
    : deltaIsPositiveWhenLower ? variation < 0 : variation > 0;
  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 14,
        padding: '18px 20px',
        boxShadow: 'var(--shadow-card)',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      <div className="uppercase-meta">{label}</div>
      <div
        className="tabular"
        style={{
          fontSize: 28,
          fontWeight: 600,
          color: 'var(--ink)',
          letterSpacing: '-0.02em',
          marginTop: 4,
          lineHeight: 1.05,
          whiteSpace: 'nowrap',
        }}
      >
        {fmtAR(animated)}
      </div>
      <KpiFooter variation={variation} positive={positive} sub={sub} />
    </div>
  );
};

const KPICardCobrado = ({
  value, imputado, sinAsignar, variation,
}: {
  value: number;
  imputado: number;
  sinAsignar: number;
  variation: number | null;
}) => {
  const animated = useCountUp(value, { duration: 900 });
  const positive = variation === null ? false : variation > 0;
  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 14,
        padding: '18px 20px',
        boxShadow: 'var(--shadow-card)',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      <div className="uppercase-meta">Total cobrado</div>
      <div
        className="tabular"
        style={{
          fontSize: 28,
          fontWeight: 600,
          color: 'var(--ink)',
          letterSpacing: '-0.02em',
          marginTop: 4,
          lineHeight: 1.05,
          whiteSpace: 'nowrap',
        }}
      >
        {fmtAR(animated)}
      </div>
      <KpiFooter
        variation={variation}
        positive={positive}
        sub={
          <>
            <span style={{ color: 'var(--positive)', fontWeight: 600 }}>{fmtAR(imputado)}</span> imputado
            {sinAsignar > 0 && (
              <> · <span style={{ color: 'var(--attention)', fontWeight: 600 }}>{fmtAR(sinAsignar)}</span> sin asignar</>
            )}
          </>
        }
        subWarning={sinAsignar > 0}
      />
    </div>
  );
};

const KpiFooter = ({
  variation, positive, sub, subWarning,
}: {
  variation: number | null;
  positive: boolean;
  sub?: React.ReactNode;
  subWarning?: boolean;
}) => (
  <div className="flex items-center" style={{ gap: 10, marginTop: 10 }}>
    {variation !== null ? (
      <span
        className="tabular inline-flex items-center"
        style={{
          gap: 3, fontSize: 11, fontWeight: 600,
          padding: '3px 7px', borderRadius: 4,
          color: positive ? 'var(--positive)' : 'var(--negative)',
          background: positive ? 'var(--positive-bg)' : 'var(--negative-bg)',
        }}
      >
        <Icon name={variation > 0 ? 'trending-up' : 'trending-down'} size={11} strokeWidth={2} />
        {variation > 0 ? '+' : ''}{variation.toFixed(1)}%
      </span>
    ) : (
      <span style={{ fontSize: 11, color: 'var(--faded)' }}>—</span>
    )}
    {sub && (
      <span
        className="flex-1"
        style={{
          fontSize: 11.5,
          color: subWarning ? 'var(--attention)' : 'var(--muted)',
          lineHeight: 1.3,
        }}
      >
        {sub}
      </span>
    )}
  </div>
);

const AgingCard = ({
  aging,
}: {
  aging: { alDia: number; m3: number; m6: number; m9: number };
}) => {
  const total = aging.alDia + aging.m3 + aging.m6 + aging.m9 || 1;
  const buckets = [
    { label: 'Al día',    value: aging.alDia, color: 'var(--positive)' },
    { label: '> 3 meses', value: aging.m3,    color: 'var(--aging-3m)' },
    { label: '> 6 meses', value: aging.m6,    color: 'var(--aging-6m)' },
    { label: '> 9 meses', value: aging.m9,    color: 'var(--negative)' },
  ];

  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 14,
        overflow: 'hidden',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div
        className="flex items-start justify-between"
        style={{ padding: '14px 18px 12px', gap: 12 }}
      >
        <div>
          <div className="uppercase-meta">Antigüedad</div>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)', marginTop: 2 }}>
            Composición de la deuda
          </div>
        </div>
      </div>

      {/* Stacked bar */}
      <div style={{ padding: '0 18px' }}>
        <div
          className="flex"
          style={{
            height: 8, borderRadius: 99, overflow: 'hidden',
            background: 'var(--surface-3)',
          }}
        >
          {buckets.map((b, i) => (
            <div
              key={b.label}
              style={{
                width: `${(b.value / total) * 100}%`,
                background: b.color,
                borderRight: i === buckets.length - 1 ? 'none' : '1px solid rgba(255,255,255,0.55)',
              }}
              title={`${b.label}: ${fmtAR(b.value)}`}
            />
          ))}
        </div>
      </div>

      <ul style={{ listStyle: 'none', margin: 0, padding: '14px 0 16px' }}>
        {buckets.map((b) => {
          const pct = (b.value / total) * 100;
          return (
            <li
              key={b.label}
              className="flex items-center"
              style={{ gap: 10, padding: '7px 18px' }}
            >
              <span style={{ width: 8, height: 8, borderRadius: 2, background: b.color, flexShrink: 0 }} />
              <span className="flex-1 min-w-0" style={{ fontSize: 12.5, color: 'var(--ink)' }}>{b.label}</span>
              <span
                className="tabular"
                style={{
                  fontSize: 12.5, color: 'var(--ink-2)', fontWeight: 500,
                  whiteSpace: 'nowrap',
                }}
              >
                {fmtAR(b.value)}
              </span>
              <span
                className="tabular"
                style={{
                  fontSize: 11.5, color: 'var(--muted)',
                  width: 48, textAlign: 'right', whiteSpace: 'nowrap', flexShrink: 0,
                }}
              >
                {pct.toFixed(1)}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
