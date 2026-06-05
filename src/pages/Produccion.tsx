import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { fmtInt, fmtAR } from '../lib/format';
import { MES_CORTOS } from '../store/historial';
import { useLiveData } from '../store/liveData';
import { normalizarNombre } from '../lib/normalizar';
import {
  getFacturacionMensual, FacturacionMensualRow, guardarFacturacionMensual,
} from '../lib/repository';
import { getAnalisisPorDimensionMes, AnalisisDimMes, Dimension } from '../lib/analisis';
import { procesarFacturadoPeriodo, FacturadoPeriodoResult } from '../lib/sync';

const isoHoy = () => new Date();
const isoStr = (d: Date) => d.toISOString().slice(0, 10);
const primerDiaMes = () => { const d = isoHoy(); return isoStr(new Date(d.getFullYear(), d.getMonth(), 1)); };
const ultimoDiaMes = () => { const d = isoHoy(); return isoStr(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const mesLabelK = (k: number) => `${MES_CORTOS[(k % 100) - 1]} ${Math.floor(k / 100)}`;

/**
 * Producción: módulo de facturación por mes (leyendo los resúmenes de Drive y
 * filtrando por fecha) + el cruce con la cantidad de análisis de SistemaVET.
 */
export const Produccion = () => {
  const veterinarios = useLiveData((s) => s.veterinarios);

  // ── Módulo 1: facturado por período ──
  const [desde, setDesde] = useState(primerDiaMes());
  const [hasta, setHasta] = useState(ultimoDiaMes());
  const [procesando, setProcesando] = useState(false);
  const [resultado, setResultado] = useState<FacturadoPeriodoResult | null>(null);
  const [guardado, setGuardado] = useState<string | null>(null);
  const [dim, setDim] = useState<Dimension>('localidad');

  // ── Módulo 2: cruce ──
  const [facturacion, setFacturacion] = useState<FacturacionMensualRow[]>([]);
  const [analisisVet, setAnalisisVet] = useState<AnalisisDimMes[]>([]);
  const recargarCruce = () => {
    getFacturacionMensual().then(setFacturacion).catch(() => {});
    getAnalisisPorDimensionMes('veterinario').then(setAnalisisVet).catch(() => {});
  };
  useEffect(() => { recargarCruce(); }, []);

  const procesar = async () => {
    setProcesando(true); setResultado(null); setGuardado(null);
    try {
      const r = await procesarFacturadoPeriodo(desde, hasta);
      setResultado(r);
    } catch (e) {
      setResultado({ ok: false, total: 0, porVet: [], sinMaestro: 0, archivos: 0, errores: [e instanceof Error ? e.message : String(e)] });
    } finally {
      setProcesando(false);
    }
  };

  const guardarSnapshot = async () => {
    if (!resultado) return;
    const [y, m] = desde.split('-').map((x) => parseInt(x, 10));
    const n = await guardarFacturacionMensual(y, m, resultado.porVet);
    setGuardado(`Guardado: facturación de ${MES_CORTOS[m - 1]} ${y} (${n} veterinarios).`);
    recargarCruce();
  };

  // Desglose del resultado por la dimensión elegida.
  const desglose = useMemo(() => {
    if (!resultado) return [];
    const map = new Map<string, number>();
    for (const r of resultado.porVet) {
      const k = dim === 'localidad' ? (r.localidad || '(sin localidad)')
        : dim === 'viajante' ? (r.viajante || '(sin viajante)') : r.nombre;
      map.set(k, (map.get(k) || 0) + r.facturado);
    }
    return [...map.entries()].map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v);
  }, [resultado, dim]);

  // ── Cruce facturación × análisis (por mes guardado) ──
  const cruce = useMemo(() => {
    if (facturacion.length === 0) return null;
    const fmKey = (a: number, m: number) => a * 100 + m;
    const months = [...new Set(facturacion.map((r) => fmKey(r.anio, r.mes)))].sort((a, b) => a - b);

    const vetById = new Map<number, { loc: string; via: string; nom: string }>();
    const vetByNorm = new Map<string, { loc: string; via: string; nom: string }>();
    for (const v of veterinarios) {
      const info = { loc: v.localidad || '(sin localidad)', via: v.viajante || '(sin viajante)', nom: v.nombre };
      vetById.set(v.id, info);
      vetByNorm.set(normalizarNombre(v.nombre), info);
    }
    const keyOf = (i: { loc: string; via: string; nom: string }) =>
      dim === 'localidad' ? i.loc : dim === 'viajante' ? i.via : i.nom;

    // facturado[key][monthK] y cantidad[key][monthK]
    const fac = new Map<string, Map<number, number>>();
    const can = new Map<string, Map<number, number>>();
    const add = (mp: Map<string, Map<number, number>>, key: string, mk: number, val: number) => {
      let inner = mp.get(key); if (!inner) { inner = new Map(); mp.set(key, inner); }
      inner.set(mk, (inner.get(mk) || 0) + val);
    };
    for (const r of facturacion) {
      const vi = vetById.get(r.veterinario_id); if (!vi) continue;
      add(fac, keyOf(vi), fmKey(r.anio, r.mes), r.facturado);
    }
    const monthSet = new Set(months);
    for (const r of analisisVet) {
      const mk = fmKey(r.anio, r.mes);
      if (!monthSet.has(mk)) continue; // solo meses con facturación guardada
      const vi = vetByNorm.get(normalizarNombre(r.clave)); if (!vi) continue;
      add(can, keyOf(vi), mk, r.cantidad);
    }

    const keys = [...new Set([...fac.keys(), ...can.keys()])].sort();
    const rows: Array<{ key: string; mk: number; fact: number; cant: number; precio: number | null; first: boolean }> = [];
    for (const key of keys) {
      let first = true;
      for (const mk of months) {
        const fact = fac.get(key)?.get(mk) || 0;
        const cant = can.get(key)?.get(mk) || 0;
        if (fact === 0 && cant === 0) continue;
        rows.push({ key, mk, fact, cant, precio: cant > 0 ? fact / cant : null, first });
        first = false;
      }
    }
    return { months, rows };
  }, [facturacion, analisisVet, veterinarios, dim]);

  const dims: Dimension[] = ['localidad', 'veterinario', 'viajante'];
  const dimToggle = (
    <div className="flex items-center" style={{ gap: 6 }}>
      {dims.map((d) => (
        <button
          key={d}
          onClick={() => setDim(d)}
          style={{
            height: 30, padding: '0 12px', borderRadius: 99,
            border: `1px solid ${dim === d ? 'var(--brand)' : 'var(--line)'}`,
            background: dim === d ? 'var(--brand-soft)' : 'var(--surface)',
            color: dim === d ? 'var(--brand)' : 'var(--ink-2)',
            fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font-sans)',
          }}
        >
          {d === 'localidad' ? 'Localidad' : d === 'veterinario' ? 'Veterinario' : 'Viajante'}
        </button>
      ))}
    </div>
  );

  return (
    <div>
      <PageHeader
        eyebrow="Facturación × Análisis"
        title="Producción"
        subtitle="Facturado por mes (de los resúmenes) cruzado con la cantidad de análisis"
        breadcrumb="Producción"
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <div className="flex flex-col" style={{ gap: 16 }}>

          {/* ── Módulo 1: calcular facturado del período ── */}
          <Card title="Facturado del mes" eyebrow="Filtrá el período y procesá los resúmenes de Drive">
            <div style={{ padding: '14px 18px' }}>
              <div className="flex items-end" style={{ gap: 12, flexWrap: 'wrap' }}>
                <label style={{ fontSize: 11.5 }}>
                  <div className="uppercase-meta" style={{ marginBottom: 4 }}>Desde</div>
                  <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="vc-input" style={{ width: 160 }} />
                </label>
                <label style={{ fontSize: 11.5 }}>
                  <div className="uppercase-meta" style={{ marginBottom: 4 }}>Hasta</div>
                  <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="vc-input" style={{ width: 160 }} />
                </label>
                <button onClick={procesar} disabled={procesando} className="vc-btn-primary" style={{ height: 38 }}>
                  {procesando ? (<><Icon name="loader" size={13} style={{ animation: 'vc-spin 0.8s linear infinite' }} /> Procesando…</>) : (<><Icon name="refresh-cw" size={13} /> Procesar</>)}
                </button>
              </div>

              {resultado && !resultado.ok && resultado.errores.length > 0 && (
                <div style={{ marginTop: 12, background: 'var(--negative-bg)', color: 'var(--negative)', border: '1px solid var(--negative-line)', borderRadius: 6, padding: '8px 10px', fontSize: 12 }}>
                  {resultado.errores[0]}
                </div>
              )}

              {resultado && resultado.ok && (
                <div style={{ marginTop: 14 }}>
                  <div className="flex items-center" style={{ gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <div className="uppercase-meta">Total facturado del período</div>
                      <div className="tabular" style={{ fontSize: 26, fontWeight: 600, color: 'var(--ink)', letterSpacing: '-0.02em' }}>{fmtAR(resultado.total)}</div>
                    </div>
                    <div style={{ marginLeft: 'auto' }}>{dimToggle}</div>
                    <button onClick={guardarSnapshot} className="vc-btn-primary" style={{ height: 36, background: 'var(--positive)', borderColor: 'var(--positive)' }}>
                      <Icon name="check" size={13} strokeWidth={2.4} /> Guardar snapshot del mes
                    </button>
                  </div>
                  {resultado.sinMaestro > 0 && (
                    <div style={{ marginTop: 6, fontSize: 11, color: 'var(--muted)' }}>
                      {fmtAR(resultado.sinMaestro)} de vets que no están en el maestro (no se incluyen en el desglose).
                    </div>
                  )}
                  {guardado && (
                    <div style={{ marginTop: 8, background: 'var(--positive-bg)', color: 'var(--positive)', border: '1px solid var(--positive-line)', borderRadius: 6, padding: '7px 10px', fontSize: 12, fontWeight: 500 }}>
                      {guardado}
                    </div>
                  )}

                  {/* desglose por dimensión */}
                  <div className="scroll-thin" style={{ marginTop: 12, maxHeight: 340, overflowY: 'auto', border: '1px solid var(--line-2)', borderRadius: 8 }}>
                    {desglose.map((r, i) => (
                      <div key={r.k} className="flex items-center" style={{ gap: 12, padding: '8px 14px', borderTop: i === 0 ? 'none' : '1px solid var(--line-2)' }}>
                        <span className="flex-1 truncate" style={{ fontSize: 12.5, color: 'var(--ink)', fontWeight: 500 }} title={r.k}>{r.k}</span>
                        <span className="tabular" style={{ fontSize: 12.5, color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(r.v)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Card>

          {/* ── Módulo 2: cruce facturación × análisis ── */}
          <Card title="Facturado vs cantidad de análisis" eyebrow="Cruce por mes — producción real vs inflación">
            {!cruce || cruce.rows.length === 0 ? (
              <Empty msg="Todavía no hay snapshots de facturación guardados. Procesá un mes arriba y guardá el snapshot; con 2 o más meses se ve la comparación." />
            ) : (
              <>
                <div style={{ padding: '12px 18px 0' }}>{dimToggle}</div>
                <div className="flex items-center" style={{ gap: 12, padding: '12px 18px 6px' }}>
                  <span className="uppercase-meta" style={{ width: 160 }}>{dim}</span>
                  <span className="uppercase-meta flex-1">Mes</span>
                  <span className="uppercase-meta" style={{ width: 120, textAlign: 'right' }}>Facturado</span>
                  <span className="uppercase-meta" style={{ width: 80, textAlign: 'right' }}>Análisis</span>
                  <span className="uppercase-meta" style={{ width: 96, textAlign: 'right' }}>$/análisis</span>
                </div>
                <div className="scroll-thin" style={{ maxHeight: 460, overflowY: 'auto' }}>
                  {cruce.rows.map((r) => (
                    <div key={r.key + '-' + r.mk} className="flex items-center" style={{ gap: 12, padding: '7px 18px', borderTop: r.first ? '1px solid var(--line)' : '1px solid var(--line-2)' }}>
                      <span className="truncate" style={{ width: 160, fontSize: 12.5, color: r.first ? 'var(--ink)' : 'var(--faded)', fontWeight: r.first ? 600 : 400 }} title={r.key}>
                        {r.first ? r.key : ''}
                      </span>
                      <span className="flex-1" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{mesLabelK(r.mk)}</span>
                      <span className="tabular" style={{ width: 120, textAlign: 'right', fontSize: 12.5, color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(r.fact)}</span>
                      <span className="tabular" style={{ width: 80, textAlign: 'right', fontSize: 12.5, color: 'var(--ink-2)' }}>{fmtInt(r.cant)}</span>
                      <span className="tabular" style={{ width: 96, textAlign: 'right', fontSize: 12.5, color: 'var(--ink-2)' }}>{r.precio !== null ? fmtAR(r.precio) : '—'}</span>
                    </div>
                  ))}
                </div>
                <div style={{ padding: '10px 18px 14px', fontSize: 11, color: 'var(--muted)', lineHeight: 1.5, borderTop: '1px solid var(--line-2)' }}>
                  Mirá un mismo {dim} en meses distintos: si <b>subió el facturado</b> pero <b>bajó la cantidad de análisis</b> (el <b>$/análisis</b> saltó) → facturaste más por <b style={{ color: 'var(--negative)' }}>inflación</b>, no por más trabajo. Si subió el facturado <b>y</b> la cantidad → <b style={{ color: 'var(--positive)' }}>creció la producción real</b>.
                </div>
              </>
            )}
          </Card>

        </div>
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

const Empty = ({ msg }: { msg: string }) => (
  <div className="text-center" style={{ padding: '40px 18px', color: 'var(--muted)', fontSize: 13, fontStyle: 'italic' }}>{msg}</div>
);
