import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { fmtInt } from '../lib/format';
import { MES_CORTOS } from '../store/historial';
import {
  getAnalisisTotalPorMes, getAnalisisPorDimensionMes,
  AnalisisTotalMes, AnalisisDimMes, Dimension,
} from '../lib/analisis';

/**
 * Producción: cruza la cantidad de análisis de SistemaVET para ver si una
 * localidad / veterinario / viajante está trabajando MÁS o MENOS.
 *
 * Cómo se mide "subió o bajó" (importante):
 *  - Se compara **año contra año, mismo período**: lo que va del año
 *    seleccionado (hasta el último mes con datos) contra los MISMOS meses del
 *    año anterior. Así se neutraliza la estacionalidad y el problema del mes
 *    en curso incompleto (abril 2026 se compara con ene–abr 2025, no con un
 *    mes entero).
 *  - Como medimos CANTIDAD de análisis (no pesos), la inflación no molesta:
 *    el % de variación es real.
 */
export const Produccion = () => {
  const [totales, setTotales] = useState<AnalisisTotalMes[]>([]);
  const [dim, setDim] = useState<Dimension>('localidad');
  const [dimCache, setDimCache] = useState<Partial<Record<Dimension, AnalisisDimMes[]>>>({});
  const [anio, setAnio] = useState<number | null>(null);
  const [cargando, setCargando] = useState(true);

  // Carga inicial: totales por mes.
  useEffect(() => {
    let vivo = true;
    getAnalisisTotalPorMes().then((t) => {
      if (!vivo) return;
      setTotales(t);
      const anios = t.map((r) => parseInt(r.mes.slice(0, 4), 10));
      if (anios.length) setAnio(Math.max(...anios));
      setCargando(false);
    });
    return () => { vivo = false; };
  }, []);

  // Carga perezosa de la dimensión elegida (con caché).
  useEffect(() => {
    if (dimCache[dim]) return;
    let vivo = true;
    getAnalisisPorDimensionMes(dim).then((d) => {
      if (vivo) setDimCache((c) => ({ ...c, [dim]: d }));
    });
  }, [dim, dimCache]);

  const anios = useMemo(() => {
    const s = new Set(totales.map((r) => parseInt(r.mes.slice(0, 4), 10)));
    return [...s].sort((a, b) => b - a);
  }, [totales]);

  // Volumen mensual del año elegido (12 meses, sin mezclar años).
  const volumenAnio = useMemo(() => {
    const arr = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, cantidad: 0 }));
    for (const r of totales) {
      const y = parseInt(r.mes.slice(0, 4), 10);
      const m = parseInt(r.mes.slice(5, 7), 10);
      if (y === anio && m >= 1 && m <= 12) arr[m - 1].cantidad = r.cantidad;
    }
    return arr;
  }, [totales, anio]);

  const ultimoMesConDatos = useMemo(() => {
    let max = 0;
    for (const v of volumenAnio) if (v.cantidad > 0) max = v.mes;
    return max;
  }, [volumenAnio]);

  // Comparación año vs año (mismo período) por la dimensión elegida.
  const filas = useMemo(() => {
    const data = dimCache[dim] || [];
    if (!anio || ultimoMesConDatos === 0) return [];
    const acc = new Map<string, { actual: number; prev: number }>();
    for (const r of data) {
      if (r.mes > ultimoMesConDatos) continue;
      const cur = acc.get(r.clave) || { actual: 0, prev: 0 };
      if (r.anio === anio) cur.actual += r.cantidad;
      else if (r.anio === anio - 1) cur.prev += r.cantidad;
      acc.set(r.clave, cur);
    }
    const out = [...acc.entries()].map(([clave, v]) => {
      const delta = v.prev > 0 ? ((v.actual - v.prev) / v.prev) * 100 : null;
      return { clave, actual: v.actual, prev: v.prev, delta };
    }).filter((r) => r.actual > 0 || r.prev > 0);
    // Caídas primero (las que tienen base de comparación); nuevas al final.
    out.sort((a, b) => {
      if (a.delta === null && b.delta === null) return b.actual - a.actual;
      if (a.delta === null) return 1;
      if (b.delta === null) return -1;
      return a.delta - b.delta;
    });
    return out;
  }, [dimCache, dim, anio, ultimoMesConDatos]);

  const totalActual = filas.reduce((s, r) => s + r.actual, 0);
  const totalPrev = filas.reduce((s, r) => s + r.prev, 0);
  const deltaTotal = totalPrev > 0 ? ((totalActual - totalPrev) / totalPrev) * 100 : null;
  const maxVolMes = Math.max(...volumenAnio.map((v) => v.cantidad), 1);
  const periodoTxt = ultimoMesConDatos > 0 ? `ene–${MES_CORTOS[ultimoMesConDatos - 1].toLowerCase()}` : '';

  const sinDatos = !cargando && totales.length === 0;

  return (
    <div>
      <PageHeader
        eyebrow="Análisis · SistemaVET"
        title="Producción"
        subtitle="¿Sube o baja el trabajo por localidad, veterinario o viajante?"
        breadcrumb="Producción"
        actions={anios.length > 0 ? (
          <select
            value={anio ?? ''}
            onChange={(e) => setAnio(parseInt(e.target.value, 10))}
            style={{
              height: 34, padding: '0 28px 0 12px', borderRadius: 'var(--r)',
              border: '1px solid var(--line)', background: 'var(--surface)',
              color: 'var(--ink)', fontSize: 13, fontFamily: 'var(--font-sans)', cursor: 'pointer',
            }}
          >
            {anios.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        ) : undefined}
      />

      <div style={{ padding: '24px 32px 40px' }}>
        {sinDatos ? (
          <Empty msg="No se encontró SistemaVET en esta PC (o no tiene datos de análisis). La página se completa sola cuando esté disponible." />
        ) : cargando ? (
          <Empty msg="Cargando análisis…" />
        ) : (
          <div className="flex flex-col" style={{ gap: 16 }}>
            {/* Volumen del año elegido */}
            <Card title={`Volumen de análisis · ${anio}`} eyebrow="Cantidad por mes (sin mezclar años)">
              <div style={{ padding: '12px 18px 16px' }}>
                {volumenAnio.map((v) => (
                  <div key={v.mes} className="flex items-center" style={{ gap: 12, padding: '4px 0' }}>
                    <span style={{ width: 42, fontSize: 11.5, color: 'var(--ink-2)' }}>{MES_CORTOS[v.mes - 1]}</span>
                    <span className="flex-1 min-w-0">
                      <BarMini value={v.cantidad} max={maxVolMes} />
                    </span>
                    <span className="tabular" style={{ width: 72, textAlign: 'right', fontSize: 12, color: v.cantidad ? 'var(--ink)' : 'var(--faded)', fontWeight: 600 }}>
                      {v.cantidad ? fmtInt(v.cantidad) : '—'}
                    </span>
                  </div>
                ))}
                {ultimoMesConDatos > 0 && (
                  <div style={{ marginTop: 8, fontSize: 11, color: 'var(--muted)' }}>
                    El último mes con datos puede estar incompleto. Para comparar, abajo se usa el mismo período de cada año.
                  </div>
                )}
              </div>
            </Card>

            {/* Cruce: ¿sube o baja? */}
            <Card
              title="¿Sube o baja la producción?"
              eyebrow={`${anio} vs ${anio ? anio - 1 : ''} · mismo período (${periodoTxt})`}
            >
              {/* Selector de dimensión */}
              <div className="flex items-center" style={{ gap: 6, padding: '12px 18px 0' }}>
                {(['localidad', 'veterinario', 'viajante'] as Dimension[]).map((d) => (
                  <button
                    key={d}
                    onClick={() => setDim(d)}
                    style={{
                      height: 30, padding: '0 12px', borderRadius: 99,
                      border: `1px solid ${dim === d ? 'var(--brand)' : 'var(--line)'}`,
                      background: dim === d ? 'var(--brand-soft)' : 'var(--surface)',
                      color: dim === d ? 'var(--brand)' : 'var(--ink-2)',
                      fontSize: 12, fontWeight: 600, cursor: 'pointer',
                      fontFamily: 'var(--font-sans)', textTransform: 'capitalize',
                    }}
                  >
                    {d === 'localidad' ? 'Localidad' : d === 'veterinario' ? 'Veterinario' : 'Viajante'}
                  </button>
                ))}
                {deltaTotal !== null && (
                  <span className="tabular" style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--muted)' }}>
                    Total: {fmtInt(totalActual)} vs {fmtInt(totalPrev)}{' '}
                    <DeltaTxt delta={deltaTotal} />
                  </span>
                )}
              </div>

              {/* Encabezado */}
              <div className="flex items-center" style={{ gap: 12, padding: '12px 18px 6px' }}>
                <span className="uppercase-meta flex-1">{dim}</span>
                <span className="uppercase-meta" style={{ width: 90, textAlign: 'right' }}>{anio}</span>
                <span className="uppercase-meta" style={{ width: 90, textAlign: 'right' }}>{anio ? anio - 1 : ''}</span>
                <span className="uppercase-meta" style={{ width: 90, textAlign: 'right' }}>Variación</span>
              </div>

              <div className="scroll-thin" style={{ maxHeight: 460, overflowY: 'auto' }}>
                {filas.length === 0 ? (
                  <Empty msg="Sin datos para comparar en este período." />
                ) : filas.map((f) => (
                  <div key={f.clave} className="flex items-center" style={{ gap: 12, padding: '8px 18px', borderTop: '1px solid var(--line-2)' }}>
                    <span className="flex-1 truncate" style={{ fontSize: 12.5, color: 'var(--ink)', fontWeight: 500 }} title={f.clave}>
                      {f.clave}
                    </span>
                    <span className="tabular" style={{ width: 90, textAlign: 'right', fontSize: 12.5, color: 'var(--ink)', fontWeight: 600 }}>
                      {fmtInt(f.actual)}
                    </span>
                    <span className="tabular" style={{ width: 90, textAlign: 'right', fontSize: 12.5, color: 'var(--muted)' }}>
                      {fmtInt(f.prev)}
                    </span>
                    <span style={{ width: 90, textAlign: 'right' }}>
                      {f.delta === null
                        ? <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--brand)', background: 'var(--brand-soft)', border: '1px solid var(--brand-line)', padding: '2px 6px', borderRadius: 4 }}>NUEVO</span>
                        : <DeltaPill delta={f.delta} />}
                    </span>
                  </div>
                ))}
              </div>

              <div style={{ padding: '10px 18px 14px', fontSize: 11, color: 'var(--muted)', lineHeight: 1.45, borderTop: '1px solid var(--line-2)' }}>
                <span style={{ color: 'var(--negative)', fontWeight: 600 }}>↓ rojo</span> = hace menos análisis que el año pasado (posible caída de producción / competencia).{' '}
                Ordenado de mayor caída a mayor crecimiento. "NUEVO" = no tenía análisis en {anio ? anio - 1 : ''}.
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
};

/* ───── Subcomponentes ───── */

const Card = ({ title, eyebrow, children }: { title: string; eyebrow?: string; children: React.ReactNode }) => (
  <section style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, boxShadow: 'var(--shadow-card)', overflow: 'hidden' }}>
    <header style={{ padding: '14px 18px', borderBottom: '1px solid var(--line-2)' }}>
      {eyebrow && <div className="uppercase-meta">{eyebrow}</div>}
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)', marginTop: 2 }}>{title}</div>
    </header>
    {children}
  </section>
);

const BarMini = ({ value, max }: { value: number; max: number }) => {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div style={{ height: 8, borderRadius: 99, background: 'var(--surface-2)', overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${pct}%`, background: 'var(--brand)', borderRadius: 99 }} />
    </div>
  );
};

const DeltaPill = ({ delta }: { delta: number }) => {
  const baja = delta < -0.05, sube = delta > 0.05;
  const color = baja ? 'var(--negative)' : sube ? 'var(--positive)' : 'var(--muted)';
  const bg = baja ? 'var(--negative-bg)' : sube ? 'var(--positive-bg)' : 'var(--surface-3)';
  const line = baja ? 'var(--negative-line)' : sube ? 'var(--positive-line)' : 'var(--line)';
  return (
    <span className="inline-flex items-center tabular" style={{ gap: 3, background: bg, color, border: `1px solid ${line}`, padding: '2px 6px', borderRadius: 4, fontSize: 10.5, fontWeight: 600 }}>
      <Icon name={baja ? 'trending-down' : sube ? 'trending-up' : 'minus'} size={10} strokeWidth={2.2} />
      {delta > 0 ? '+' : ''}{delta.toFixed(0)}%
    </span>
  );
};

const DeltaTxt = ({ delta }: { delta: number }) => {
  const color = delta < -0.05 ? 'var(--negative)' : delta > 0.05 ? 'var(--positive)' : 'var(--muted)';
  return <span style={{ color, fontWeight: 700 }}>({delta > 0 ? '+' : ''}{delta.toFixed(0)}%)</span>;
};

const Empty = ({ msg }: { msg: string }) => (
  <div className="text-center" style={{ padding: '48px 18px', color: 'var(--muted)', fontSize: 13, fontStyle: 'italic' }}>{msg}</div>
);
