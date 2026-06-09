import { useMemo, useState } from 'react';
import { Modal } from '../components/Modal';
import { Icon } from '../components/Icon';
import {
  useHistorial, getSnapshot, getYearsAvailable, variacion,
  MES_NOMBRES, MES_CORTOS, Snapshot,
} from '../store/historial';
import { useLiveData } from '../store/liveData';
import { fmtAR, fmtPct } from '../lib/format';

interface HistorialModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Modal de historial mensual rediseñado.
 * Mantiene la lógica de useHistorial completa: getYearsAvailable, getSnapshot,
 * variacion, saveSnapshot, removeSnapshot.
 */
export const HistorialModal = ({ open, onClose }: HistorialModalProps) => {
  const { snapshots, saveSnapshot, removeSnapshot } = useHistorial();
  const kpisActuales = useLiveData((s) => s.kpis);
  const hayPagosManuales = useLiveData((s) => s.vetIdsConPagoManual.length > 0);
  const [showManual, setShowManual] = useState(false);

  const now = new Date();
  const currentYear = now.getFullYear();

  const years = useMemo(() => getYearsAvailable(snapshots), [snapshots]);
  const [selectedYear, setSelectedYear] = useState(currentYear);

  const snapsThisYear = useMemo(
    () => snapshots.filter((s) => s.year === selectedYear),
    [snapshots, selectedYear]
  );
  const hasDataThisYear = snapsThisYear.length > 0;

  return (
    <Modal open={open} onClose={onClose} width={1080}>
      {/* Header */}
      <div style={{ padding: '16px 24px 0', background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
        <div className="flex items-start justify-between" style={{ gap: 16 }}>
          <div className="flex items-start" style={{ gap: 12 }}>
            <span
              className="flex items-center justify-center shrink-0"
              style={{
                width: 32, height: 32, borderRadius: 8,
                background: 'var(--brand-soft)', color: 'var(--brand)',
                border: '1px solid var(--brand-line)',
                marginTop: 2,
              }}
            >
              <Icon name="calendar-clock" size={14} strokeWidth={1.9} />
            </span>
            <div>
              <div className="uppercase-meta">Evolución</div>
              <div
                style={{
                  fontSize: 18, fontWeight: 600, color: 'var(--ink)',
                  letterSpacing: '-0.01em', marginTop: 1,
                }}
              >
                Historial mensual
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                Registro de cada mes con sus variaciones respecto al período anterior
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              width: 30, height: 30, border: '1px solid var(--line)',
              background: 'var(--surface)', borderRadius: 6,
              color: 'var(--muted)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon name="x" size={14} />
          </button>
        </div>

        {/* Acciones */}
        <div className="flex items-center" style={{ gap: 8, marginTop: 14 }}>
          <button onClick={() => setShowManual(!showManual)} className="vc-btn-primary">
            <Icon name="pencil" size={12} strokeWidth={2.2} />
            {showManual ? 'Cerrar formulario' : 'Cargar mes'}
          </button>
          <div style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--muted)' }}>
            <span className="tabular" style={{ color: 'var(--ink)', fontWeight: 600 }}>
              {snapshots.length}
            </span>
            {' '}mes{snapshots.length !== 1 ? 'es' : ''} guardado{snapshots.length !== 1 ? 's' : ''}
          </div>
        </div>

        {showManual && (
          <ManualForm
            kpisActuales={kpisActuales}
            hayPagosManuales={hayPagosManuales}
            onSave={(s) => {
              saveSnapshot(s).catch((e) => console.error('Error guardando mes:', e));
              setShowManual(false);
            }}
            onCancel={() => setShowManual(false)}
          />
        )}

        {/* Selector de año */}
        <div className="flex items-center" style={{ gap: 0, marginTop: 14 }}>
          {years.map((y) => {
            const active = selectedYear === y;
            return (
              <button
                key={y}
                onClick={() => setSelectedYear(y)}
                style={{
                  position: 'relative',
                  height: 34,
                  padding: '0 14px',
                  background: 'transparent', border: 'none',
                  fontSize: 12.5, fontWeight: active ? 600 : 500,
                  color: active ? 'var(--ink)' : 'var(--muted)',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-sans)',
                  transition: 'color 100ms ease',
                }}
              >
                {y}
                {active && (
                  <span
                    style={{
                      position: 'absolute',
                      left: 12, right: 12,
                      bottom: -1, height: 2,
                      background: 'var(--brand)', borderRadius: 99,
                      animation: 'vc-fadeUp .15s cubic-bezier(0.32,0.72,0,1) both',
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div
        className="scroll-thin"
        style={{
          padding: '20px 24px',
          maxHeight: '65vh',
          overflow: 'auto',
          background: 'var(--surface)',
        }}
      >
        {hasDataThisYear ? (
          <YearView
            year={selectedYear}
            snapshots={snapshots}
            onRemove={(m) => { removeSnapshot(selectedYear, m).catch((e) => console.error('Error borrando snapshot:', e)); }}
          />
        ) : (
          <EmptyYear year={selectedYear} isCurrentYear={selectedYear === currentYear} />
        )}
      </div>
    </Modal>
  );
};

/* ───────────── Vista del año seleccionado ───────────── */

const YearView = ({
  year, snapshots, onRemove,
}: { year: number; snapshots: Snapshot[]; onRemove: (m: number) => void }) => {
  const monthlyData = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const month = i + 1;
      const snap = getSnapshot(snapshots, year, month);
      const prevMonth = month === 1
        ? getSnapshot(snapshots, year - 1, 12)
        : getSnapshot(snapshots, year, month - 1);
      const prevYear = getSnapshot(snapshots, year - 1, month);
      return {
        month,
        snap,
        deltaPrevMonth: snap && prevMonth ? variacion(snap.efectividad, prevMonth.efectividad) : null,
        deltaPrevYear: snap && prevYear ? variacion(snap.efectividad, prevYear.efectividad) : null,
      };
    });
  }, [year, snapshots]);

  const totales = useMemo(() => {
    const filled = monthlyData.filter((m) => m.snap);
    if (filled.length === 0) return null;
    const sum = filled.reduce(
      (acc, m) => ({
        deuda: acc.deuda + (m.snap?.deudaTotal || 0),
        pagado: acc.pagado + (m.snap?.totalPagado || 0),
      }),
      { deuda: 0, pagado: 0 }
    );
    return {
      meses: filled.length,
      pagadoTotal: sum.pagado,
      efectividadProm: filled.reduce((a, m) => a + (m.snap?.efectividad || 0), 0) / filled.length,
    };
  }, [monthlyData]);

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      {/* KPIs del año */}
      {totales && (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
          <MiniKPI label="Meses cargados"      value={`${totales.meses} / 12`}                          icon="calendar-days" tone="brand"   />
          <MiniKPI label="Cobrado en el año"   value={fmtAR(totales.pagadoTotal)}                       icon="hand-coins"    tone="positive"/>
          <MiniKPI label="Efectividad promedio" value={fmtPct(totales.efectividadProm * 100, 1)}        icon="trending-up"   tone="brand"   />
        </div>
      )}

      {/* Gráfico de evolución */}
      <ChartEfectividad data={monthlyData} />

      {/* Tabla mensual */}
      <div
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <table className="w-full tabular" style={{ fontSize: 12, borderCollapse: 'separate', borderSpacing: 0 }}>
          <thead>
            <tr>
              <Th>Mes</Th>
              <Th align="right">Deuda total</Th>
              <Th align="right">Total pagado</Th>
              <Th align="right">Diferencia</Th>
              <Th align="center">Efectividad</Th>
              <Th align="center">vs mes ant.</Th>
              <Th align="center">vs año ant.</Th>
              <Th align="center" style={{ width: 40 }}>&nbsp;</Th>
            </tr>
          </thead>
          <tbody>
            {monthlyData.map((m, i) => (
              <MonthRow
                key={m.month}
                index={i}
                monthName={MES_NOMBRES[m.month - 1]}
                snap={m.snap}
                deltaPrev={m.deltaPrevMonth}
                deltaYear={m.deltaPrevYear}
                onRemove={() => onRemove(m.month)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const MonthRow = ({
  monthName, snap, deltaPrev, deltaYear, onRemove, index,
}: {
  monthName: string;
  snap?: Snapshot;
  deltaPrev: number | null;
  deltaYear: number | null;
  onRemove: () => void;
  index: number;
}) => {
  const empty = !snap;
  return (
    <tr
      style={{
        transition: 'background 100ms ease',
        animation: `vc-softIn .25s ${Math.min(index, 12) * 0.02}s cubic-bezier(0.16,1,0.3,1) both`,
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
    >
      <Td>
        <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{monthName}</span>
      </Td>
      {empty ? (
        <td
          colSpan={7}
          style={{
            padding: '9px 12px',
            fontSize: 11.5, color: 'var(--faded)', fontStyle: 'italic',
            borderBottom: '1px solid var(--line-2)',
          }}
        >
          Sin datos
        </td>
      ) : (
        <>
          <Td align="right">
            <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(snap!.deudaTotal)}</span>
          </Td>
          <Td align="right">
            <span style={{ color: 'var(--positive)', fontWeight: 600 }}>{fmtAR(snap!.totalPagado)}</span>
          </Td>
          <Td align="right">
            <span style={{ color: 'var(--negative)', fontWeight: 600 }}>{fmtAR(snap!.saldoPendiente)}</span>
          </Td>
          <Td align="center">
            <span style={{ color: 'var(--brand)', fontWeight: 700 }}>{fmtPct(snap!.efectividad * 100, 1)}</span>
          </Td>
          <Td align="center"><DeltaPill value={deltaPrev} /></Td>
          <Td align="center"><DeltaPill value={deltaYear} /></Td>
          <Td align="center">
            <button
              onClick={onRemove}
              title="Borrar el mes guardado"
              style={{
                width: 24, height: 24, border: 'none', background: 'transparent',
                color: 'var(--muted)', cursor: 'pointer', borderRadius: 6,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 100ms ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'var(--negative-bg)';
                e.currentTarget.style.color = 'var(--negative)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
                e.currentTarget.style.color = 'var(--muted)';
              }}
            >
              <Icon name="trash-2" size={11} />
            </button>
          </Td>
        </>
      )}
    </tr>
  );
};

const DeltaPill = ({ value }: { value: number | null }) => {
  if (value === null) return <span style={{ color: 'var(--faded)', fontSize: 11 }}>—</span>;
  const positive = value > 0;
  const neutral = Math.abs(value) < 0.05;
  const color = neutral ? 'var(--muted)'    : positive ? 'var(--positive)'    : 'var(--negative)';
  const bg    = neutral ? 'var(--surface-3)': positive ? 'var(--positive-bg)' : 'var(--negative-bg)';
  const line  = neutral ? 'var(--line)'     : positive ? 'var(--positive-line)' : 'var(--negative-line)';
  const icon  = neutral ? 'minus'           : positive ? 'trending-up'        : 'trending-down';
  return (
    <span
      className="inline-flex items-center tabular"
      style={{
        gap: 3, padding: '2px 7px',
        borderRadius: 4, fontSize: 10.5, fontWeight: 600,
        background: bg, color, border: `1px solid ${line}`,
      }}
    >
      <Icon name={icon} size={10} strokeWidth={2.2} />
      {positive ? '+' : ''}{value.toFixed(1)}%
    </span>
  );
};

/* ───────────── Empty state cuando no hay datos del año ───────────── */

const EmptyYear = ({ year, isCurrentYear }: { year: number; isCurrentYear: boolean }) => (
  <div
    className="text-center"
    style={{
      padding: '48px 32px',
      border: '2px dashed var(--line-strong)',
      background: 'var(--surface-2)',
      borderRadius: 14,
    }}
  >
    <div
      className="flex items-center justify-center mx-auto"
      style={{
        width: 56, height: 56, borderRadius: 12,
        background: 'var(--brand-soft)', color: 'var(--brand)',
        border: '1px solid var(--brand-line)',
        marginBottom: 14,
      }}
    >
      <Icon name="calendar-x-2" size={24} />
    </div>
    <div
      style={{
        fontSize: 18, fontWeight: 600, color: 'var(--ink)',
        letterSpacing: '-0.01em', marginBottom: 6,
      }}
    >
      Sin datos para {year}
    </div>
    <div
      className="mx-auto"
      style={{ fontSize: 12.5, color: 'var(--muted)', maxWidth: 480, lineHeight: 1.55 }}
    >
      {isCurrentYear
        ? 'Todavía no hay ningún mes capturado este año. Apretá "Cargar mes" arriba y usá el botón "Cargar datos actuales" para que se complete con los KPIs del momento.'
        : `No hay meses cargados para ${year}. Si tenés datos de ese año podés agregarlos manualmente con "Cargar mes".`}
    </div>
  </div>
);

/* ───────────── Mini KPI cards ───────────── */

const TONE_MAP: Record<string, { color: string; bg: string; line: string }> = {
  brand:    { color: 'var(--brand)',    bg: 'var(--brand-soft)',   line: 'var(--brand-line)' },
  positive: { color: 'var(--positive)', bg: 'var(--positive-bg)',  line: 'var(--positive-line)' },
  attention:{ color: 'var(--attention)',bg: 'var(--attention-bg)', line: 'var(--attention-line)' },
};

const MiniKPI = ({ label, value, icon, tone = 'brand' }: { label: string; value: string; icon: string; tone?: string }) => {
  const t = TONE_MAP[tone] || TONE_MAP.brand;
  return (
    <div
      className="flex items-center"
      style={{
        gap: 12, padding: '12px 14px',
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 10,
      }}
    >
      <span
        className="flex items-center justify-center shrink-0"
        style={{
          width: 32, height: 32, borderRadius: 8,
          background: t.bg, color: t.color,
          border: `1px solid ${t.line}`,
        }}
      >
        <Icon name={icon} size={14} />
      </span>
      <div className="min-w-0">
        <div className="uppercase-meta">{label}</div>
        <div
          className="tabular truncate"
          style={{
            fontSize: 17, fontWeight: 600, color: 'var(--ink)',
            letterSpacing: '-0.01em', marginTop: 1,
          }}
        >
          {value}
        </div>
      </div>
    </div>
  );
};

/* ───────────── Gráfico de evolución (SVG nativo, sin libs) ───────────── */

const ChartEfectividad = ({
  data,
}: {
  data: Array<{ month: number; snap?: Snapshot }>;
}) => {
  const W = 980, H = 220, padL = 40, padR = 12, padT = 16, padB = 30;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const points = data.map((d, i) => {
    const x = padL + (i / 11) * innerW;
    const efec = d.snap ? d.snap.efectividad * 100 : null;
    return { x, efec };
  });

  const segs: Array<Array<{ x: number; y: number }>> = [];
  let cur: Array<{ x: number; y: number }> = [];
  points.forEach((p) => {
    if (p.efec !== null) {
      cur.push({ x: p.x, y: padT + innerH - (p.efec / 100) * innerH });
    } else {
      if (cur.length > 0) segs.push(cur);
      cur = [];
    }
  });
  if (cur.length > 0) segs.push(cur);

  const hasAny = segs.some((s) => s.length > 0);

  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 12,
        padding: '14px 16px',
      }}
    >
      <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)' }}>
          Efectividad mensual
        </div>
        <div style={{ fontSize: 10.5, color: 'var(--faded)' }}>eje Y: 0% – 100%</div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block">
        {/* Líneas de referencia */}
        {[0, 25, 50, 75, 100].map((p) => {
          const y = padT + innerH - (p / 100) * innerH;
          return (
            <g key={p}>
              <line
                x1={padL} y1={y} x2={W - padR} y2={y}
                stroke="var(--line-2)" strokeWidth="1"
                strokeDasharray={p === 0 || p === 100 ? '0' : '3 4'}
              />
              <text
                x={padL - 8} y={y + 3} textAnchor="end"
                fontSize="10" fill="var(--faded)" className="mono"
              >
                {p}%
              </text>
            </g>
          );
        })}

        {/* Etiquetas de meses */}
        {points.map((p, i) => (
          <text
            key={i} x={p.x} y={H - 10}
            textAnchor="middle" fontSize="10"
            fill="var(--muted)" fontWeight="500"
          >
            {MES_CORTOS[i]}
          </text>
        ))}

        {/* Área */}
        {hasAny && segs.map((seg, idx) => {
          if (seg.length < 2) return null;
          const dArea = `M ${seg[0].x} ${padT + innerH} ${seg.map((p) => `L ${p.x} ${p.y}`).join(' ')} L ${seg[seg.length - 1].x} ${padT + innerH} Z`;
          return <path key={'a' + idx} d={dArea} fill="url(#gradEf)" opacity="0.4" />;
        })}

        {/* Línea */}
        {hasAny && segs.map((seg, idx) => {
          if (seg.length < 2) return null;
          const d = `M ${seg.map((p) => `${p.x} ${p.y}`).join(' L ')}`;
          return (
            <path
              key={'l' + idx} d={d} fill="none"
              stroke="var(--brand)" strokeWidth="2.2"
              strokeLinecap="round" strokeLinejoin="round"
              style={{
                strokeDasharray: 1500, strokeDashoffset: 1500,
                animation: 'vc-dash 1.4s .15s ease-out forwards',
              }}
            />
          );
        })}

        {/* Puntos */}
        {points.map((p, i) => p.efec !== null && (
          <g key={'p' + i}>
            <circle cx={p.x} cy={padT + innerH - (p.efec / 100) * innerH} r="4" fill="#FFFFFF" stroke="var(--brand)" strokeWidth="2" />
            <circle cx={p.x} cy={padT + innerH - (p.efec / 100) * innerH} r="1.5" fill="var(--brand)" />
          </g>
        ))}

        <defs>
          <linearGradient id="gradEf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--brand)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
      </svg>
      {!hasAny && (
        <div
          className="text-center"
          style={{ padding: '8px 0', fontSize: 11.5, color: 'var(--faded)' }}
        >
          El gráfico se completa cuando empieces a guardar meses.
        </div>
      )}
    </div>
  );
};

/* ───────────── Form para cargar mes manualmente ───────────── */

const ManualForm = ({
  onSave, onCancel, kpisActuales, hayPagosManuales,
}: {
  onSave: (s: Omit<Snapshot, 'savedAt'>) => void;
  onCancel: () => void;
  kpisActuales: { deudaTotal: number; totalCobrado: number };
  hayPagosManuales: boolean;
}) => {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [deuda, setDeuda] = useState('');
  const [pagado, setPagado] = useState('');
  const [confirmando, setConfirmando] = useState(false);

  const valid = parseFloat(deuda) > 0 && parseFloat(pagado) >= 0;

  const cargarActuales = () => {
    setDeuda(String(kpisActuales.deudaTotal));
    setPagado(String(kpisActuales.totalCobrado));
  };

  const submit = () => {
    // Si hay pagos manuales activos, avisamos antes de guardar (al guardar el
    // mes se archivan y dejan de aplicarse a las cobranzas de los próximos meses).
    if (hayPagosManuales && !confirmando) { setConfirmando(true); return; }
    const d = parseFloat(deuda);
    const p = parseFloat(pagado);
    onSave({
      year, month,
      deudaTotal: d,
      totalPagado: p,
      saldoPendiente: d - p,
      efectividad: d > 0 ? p / d : 0,
    });
  };

  return (
    <div
      style={{
        marginTop: 14,
        padding: '14px 16px',
        background: 'var(--surface-2)',
        border: '1px solid var(--line)',
        borderRadius: 10,
      }}
    >
      <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
        <div className="uppercase-meta">Cargar mes manualmente</div>
        <button
          onClick={cargarActuales}
          className="inline-flex items-center"
          style={{
            gap: 5, height: 26, padding: '0 9px',
            background: 'var(--positive)', color: '#fff',
            border: '1px solid var(--positive)', borderRadius: 6,
            fontSize: 10.5, fontWeight: 600, cursor: 'pointer',
            fontFamily: 'var(--font-sans)',
          }}
          title="Toma los KPIs actuales y los pega en los campos de abajo"
        >
          <Icon name="zap" size={10} strokeWidth={2.4} />
          Cargar datos actuales
        </button>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
        <Field label="Año">
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(parseInt(e.target.value) || now.getFullYear())}
            min="2020" max="2099"
            className="vc-input"
            style={{ height: 34, fontSize: 12.5 }}
          />
        </Field>
        <Field label="Mes">
          <select
            value={month}
            onChange={(e) => setMonth(parseInt(e.target.value))}
            style={{
              width: '100%', height: 34, padding: '0 28px 0 10px',
              background: `var(--surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%236C7384' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E") no-repeat right 10px center`,
              backgroundSize: '10px 10px',
              border: '1px solid var(--line)', borderRadius: 'var(--r)',
              fontSize: 12.5, color: 'var(--ink)',
              fontFamily: 'var(--font-sans)', appearance: 'none', cursor: 'pointer',
            }}
          >
            {MES_NOMBRES.map((n, i) => <option key={i + 1} value={i + 1}>{n}</option>)}
          </select>
        </Field>
        <Field label="Deuda total ($)">
          <input
            type="number" value={deuda} onChange={(e) => setDeuda(e.target.value)} placeholder="0"
            className="vc-input tabular"
            style={{ height: 34, fontSize: 12.5 }}
          />
        </Field>
        <Field label="Total pagado ($)">
          <input
            type="number" value={pagado} onChange={(e) => setPagado(e.target.value)} placeholder="0"
            className="vc-input tabular"
            style={{ height: 34, fontSize: 12.5 }}
          />
        </Field>
      </div>
      {confirmando && (
        <div
          className="flex items-start"
          style={{
            marginTop: 12, gap: 8, padding: '9px 11px',
            background: 'var(--attention-bg)', color: 'var(--attention)',
            border: '1px solid var(--attention-line)', borderRadius: 8,
            fontSize: 12, fontWeight: 500, lineHeight: 1.45,
          }}
        >
          <span style={{ marginTop: 1, flexShrink: 0 }}><Icon name="alert-triangle" size={14} strokeWidth={2.1} /></span>
          <span>
            Tenés <strong>pagos manuales cargados</strong>. Al guardar el mes se van a
            <strong> borrar</strong> (este mes ya los tiene contados; no se vuelven a sumar el mes que viene).
            ¿Querés guardar igual?
          </span>
        </div>
      )}
      <div className="flex items-center justify-end" style={{ gap: 8, marginTop: 12 }}>
        <button onClick={() => { setConfirmando(false); onCancel(); }} className="vc-btn-ghost" style={{ height: 30 }}>Cancelar</button>
        <button
          onClick={submit}
          disabled={!valid}
          className="vc-btn-primary"
          style={confirmando ? { height: 30, background: 'var(--attention)', borderColor: 'var(--attention)' } : { height: 30 }}
        >
          {confirmando ? 'Sí, guardar el mes' : 'Guardar mes'}
        </button>
      </div>
    </div>
  );
};

/* ───────────── Subcomponentes compartidos ───────────── */

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <label
      style={{
        display: 'block',
        fontSize: 10.5, color: 'var(--faded)',
        fontWeight: 600, marginBottom: 4,
      }}
    >
      {label}
    </label>
    {children}
  </div>
);

const Th = ({ children, align = 'left', style }: { children: React.ReactNode; align?: 'left' | 'right' | 'center'; style?: React.CSSProperties }) => (
  <th
    style={{
      textAlign: align,
      background: 'var(--surface-2)',
      color: 'var(--muted)',
      fontSize: 10, fontWeight: 600,
      textTransform: 'uppercase', letterSpacing: '0.08em',
      padding: '9px 12px',
      borderBottom: '1px solid var(--line)',
      whiteSpace: 'nowrap',
      ...style,
    }}
  >
    {children}
  </th>
);

const Td = ({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'right' | 'center' }) => (
  <td
    style={{
      textAlign: align,
      padding: '9px 12px',
      color: 'var(--ink-2)',
      borderBottom: '1px solid var(--line-2)',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </td>
);
