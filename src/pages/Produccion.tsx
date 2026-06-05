import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { fmtInt, fmtAR } from '../lib/format';
import { MES_CORTOS } from '../store/historial';
import { useLiveData } from '../store/liveData';
import { normalizarNombre } from '../lib/normalizar';
import {
  getFacturacionMensual, FacturacionMensualRow, guardarFacturacionMensual,
  getMesesFacturados, MesFacturadoRow, eliminarFacturacionMes,
} from '../lib/repository';
import { getAnalisisPorDimensionMes, AnalisisDimMes, Dimension } from '../lib/analisis';
import { procesarFacturadoPeriodo, FacturadoPeriodoResult } from '../lib/sync';

const isoHoy = () => new Date();
const isoStr = (d: Date) => d.toISOString().slice(0, 10);
const primerDiaMes = () => { const d = isoHoy(); return isoStr(new Date(d.getFullYear(), d.getMonth(), 1)); };
const ultimoDiaMes = () => { const d = isoHoy(); return isoStr(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const mesLabelK = (k: number) => `${MES_CORTOS[(k % 100) - 1]} ${Math.floor(k / 100)}`;

interface MesCruce { mk: number; fact: number; cant: number; precio: number | null }
interface EntradaCruce { key: string; total: number; meses: MesCruce[] }

/** Interpreta la variación facturado/análisis vs el mes anterior. */
const interpretar = (dF: number | null, dC: number | null): { label: string; tone: string } | null => {
  if (dF === null || dC === null) return null;
  const e = 0.05;
  const fUp = dF > e, fDown = dF < -e, cUp = dC > e, cDown = dC < -e;
  if (fUp && cDown) return { label: 'Inflación', tone: 'attention' };
  if (fUp && cUp) return { label: 'Crecimiento real', tone: 'positive' };
  if (fDown && cUp) return { label: 'Descuento / NC / precios', tone: 'brand' };
  if (fDown && cDown) return { label: 'Caída de producción', tone: 'negative' };
  return { label: 'Estable', tone: 'muted' };
};

const TONE: Record<string, { c: string; bg: string; ln: string }> = {
  positive: { c: 'var(--positive)', bg: 'var(--positive-bg)', ln: 'var(--positive-line)' },
  negative: { c: 'var(--negative)', bg: 'var(--negative-bg)', ln: 'var(--negative-line)' },
  attention: { c: 'var(--attention)', bg: 'var(--attention-bg)', ln: 'var(--attention-line)' },
  brand: { c: 'var(--brand)', bg: 'var(--brand-soft)', ln: 'var(--brand-line)' },
  muted: { c: 'var(--muted)', bg: 'var(--surface-3)', ln: 'var(--line)' },
};

export const Produccion = () => {
  const veterinarios = useLiveData((s) => s.veterinarios);

  // ── Módulo 1: facturado por período ──
  const [desde, setDesde] = useState(primerDiaMes());
  const [hasta, setHasta] = useState(ultimoDiaMes());
  const [procesando, setProcesando] = useState(false);
  const [resultado, setResultado] = useState<FacturadoPeriodoResult | null>(null);
  const [guardado, setGuardado] = useState<string | null>(null);
  const [dim, setDim] = useState<Dimension>('localidad');

  // ── Datos del cruce ──
  const [facturacion, setFacturacion] = useState<FacturacionMensualRow[]>([]);
  const [analisisVet, setAnalisisVet] = useState<AnalisisDimMes[]>([]);
  const [mesesGuardados, setMesesGuardados] = useState<MesFacturadoRow[]>([]);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);

  const recargar = () => {
    getFacturacionMensual().then(setFacturacion).catch(() => {});
    getAnalisisPorDimensionMes('veterinario').then(setAnalisisVet).catch(() => {});
    getMesesFacturados().then(setMesesGuardados).catch(() => {});
  };
  useEffect(() => { recargar(); }, []);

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
    recargar();
  };

  const borrarMes = async (anio: number, mes: number) => {
    await eliminarFacturacionMes(anio, mes);
    setConfirmDel(null);
    recargar();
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

  // ── Cruce: facturado + cantidad de análisis por (entidad, mes) ──
  const cruce = useMemo<{ months: number[]; entries: EntradaCruce[] } | null>(() => {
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
      if (!monthSet.has(mk)) continue;
      const vi = vetByNorm.get(normalizarNombre(r.clave)); if (!vi) continue;
      add(can, keyOf(vi), mk, r.cantidad);
    }

    const keys = new Set<string>([...fac.keys(), ...can.keys()]);
    const entries: EntradaCruce[] = [];
    for (const key of keys) {
      const meses: MesCruce[] = [];
      let total = 0;
      for (const mk of months) {
        const f = fac.get(key)?.get(mk) || 0;
        const c = can.get(key)?.get(mk) || 0;
        if (f === 0 && c === 0) continue;
        meses.push({ mk, fact: f, cant: c, precio: c > 0 ? f / c : null });
        total += f;
      }
      if (meses.length > 0) entries.push({ key, total, meses });
    }
    entries.sort((a, b) => b.total - a.total); // mayor facturado primero
    return { months, entries };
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

  // Filas planas para la tabla "Facturado vs análisis" (sólo facturado > 0).
  const filasTabla = useMemo(() => {
    if (!cruce) return [];
    const out: Array<{ key: string; mk: number; fact: number; cant: number; precio: number | null; first: boolean }> = [];
    for (const e of cruce.entries) {
      let first = true;
      for (const m of e.meses) {
        if (m.fact <= 0) continue;
        out.push({ key: e.key, mk: m.mk, fact: m.fact, cant: m.cant, precio: m.precio, first });
        first = false;
      }
    }
    return out;
  }, [cruce]);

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

          {/* ── Módulo 1: calcular y guardar facturado del período ── */}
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
                  <div className="scroll-thin" style={{ marginTop: 12, maxHeight: 320, overflowY: 'auto', border: '1px solid var(--line-2)', borderRadius: 8 }}>
                    {desglose.map((r, i) => (
                      <div key={r.k} className="flex items-center" style={{ gap: 12, padding: '8px 14px', borderTop: i === 0 ? 'none' : '1px solid var(--line-2)' }}>
                        <span className="flex-1 truncate" style={{ fontSize: 12.5, color: 'var(--ink)', fontWeight: 500 }} title={r.k}>{r.k}</span>
                        <span className="tabular" style={{ fontSize: 12.5, color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(r.v)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Snapshots guardados, con borrado */}
              {mesesGuardados.length > 0 && (
                <div style={{ marginTop: 16, borderTop: '1px solid var(--line-2)', paddingTop: 12 }}>
                  <div className="uppercase-meta" style={{ marginBottom: 8 }}>Snapshots guardados</div>
                  <div className="flex flex-col" style={{ gap: 6 }}>
                    {mesesGuardados.map((m) => (
                      <div key={m.anio * 100 + m.mes} className="flex items-center" style={{ gap: 10, padding: '7px 10px', background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 8 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)', width: 110 }}>{MES_CORTOS[m.mes - 1]} {m.anio}</span>
                        <span className="tabular flex-1" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{fmtAR(m.total)} · {m.vets} vets</span>
                        {confirmDel === m.anio * 100 + m.mes ? (
                          <span className="flex items-center" style={{ gap: 6 }}>
                            <span style={{ fontSize: 11.5, color: 'var(--negative)', fontWeight: 600 }}>¿Borrar?</span>
                            <button onClick={() => borrarMes(m.anio, m.mes)} style={{ height: 26, padding: '0 10px', background: 'var(--negative)', color: '#fff', border: 'none', borderRadius: 6, fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>Sí, borrar</button>
                            <button onClick={() => setConfirmDel(null)} className="vc-btn-ghost" style={{ height: 26, fontSize: 11.5 }}>No</button>
                          </span>
                        ) : (
                          <button
                            onClick={() => setConfirmDel(m.anio * 100 + m.mes)}
                            title="Borrar este snapshot"
                            style={{ width: 28, height: 28, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--muted)', borderRadius: 6, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                          >
                            <Icon name="trash-2" size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Card>

          {/* ── Módulo 2: tabla facturado vs cantidad de análisis ── */}
          <Card title="Facturado vs cantidad de análisis" eyebrow="Por mes — ordenado por facturado">
            {!cruce || filasTabla.length === 0 ? (
              <Empty msg="Todavía no hay snapshots de facturación guardados. Procesá un mes arriba y guardá el snapshot." />
            ) : (
              <>
                <div style={{ padding: '12px 18px 0' }}>{dimToggle}</div>
                <div className="flex items-center" style={{ gap: 12, padding: '12px 18px 6px' }}>
                  <span className="uppercase-meta" style={{ width: 160 }}>{dim}</span>
                  <span className="uppercase-meta flex-1">Mes</span>
                  <span className="uppercase-meta" style={{ width: 120, textAlign: 'right' }}>Facturado</span>
                  <span className="uppercase-meta" style={{ width: 80, textAlign: 'right' }}>Análisis</span>
                  <span
                    className="uppercase-meta"
                    style={{ width: 110, textAlign: 'right', cursor: 'help' }}
                    title="$ por análisis: cuánto se facturó en promedio por cada análisis realizado. Si sube pero la cantidad de análisis baja, el aumento es por inflación, no por más producción."
                  >
                    $ por análisis ⓘ
                  </span>
                </div>
                <div className="scroll-thin" style={{ maxHeight: 460, overflowY: 'auto' }}>
                  {filasTabla.map((r) => (
                    <div key={r.key + '-' + r.mk} className="flex items-center" style={{ gap: 12, padding: '7px 18px', borderTop: r.first ? '1px solid var(--line)' : '1px solid var(--line-2)' }}>
                      <span className="truncate" style={{ width: 160, fontSize: 12.5, color: r.first ? 'var(--ink)' : 'var(--faded)', fontWeight: r.first ? 600 : 400 }} title={r.key}>{r.first ? r.key : ''}</span>
                      <span className="flex-1" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{mesLabelK(r.mk)}</span>
                      <span className="tabular" style={{ width: 120, textAlign: 'right', fontSize: 12.5, color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(r.fact)}</span>
                      <span className="tabular" style={{ width: 80, textAlign: 'right', fontSize: 12.5, color: 'var(--ink-2)' }}>{fmtInt(r.cant)}</span>
                      <span className="tabular" style={{ width: 110, textAlign: 'right', fontSize: 12.5, color: 'var(--ink-2)' }}>{r.precio !== null ? fmtAR(r.precio) : '—'}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>

          {/* ── Módulo 3: comparación de rentabilidad entre meses ── */}
          <Card title="Comparación de rentabilidad entre meses" eyebrow="Variación de facturado y análisis mes a mes">
            {!cruce || cruce.entries.length === 0 ? (
              <Empty msg="Guardá al menos un snapshot. Con dos o más meses aparecen las variaciones y la interpretación." />
            ) : (
              <>
                <div style={{ padding: '12px 18px 0' }}>{dimToggle}</div>
                <div className="flex items-center" style={{ gap: 10, padding: '12px 18px 6px' }}>
                  <span className="uppercase-meta" style={{ width: 150 }}>{dim}</span>
                  <span className="uppercase-meta" style={{ width: 70 }}>Mes</span>
                  <span className="uppercase-meta flex-1" style={{ textAlign: 'right' }}>Facturado</span>
                  <span className="uppercase-meta" style={{ width: 64, textAlign: 'right' }}>Δ</span>
                  <span className="uppercase-meta" style={{ width: 70, textAlign: 'right' }}>Análisis</span>
                  <span className="uppercase-meta" style={{ width: 56, textAlign: 'right' }}>Δ</span>
                  <span className="uppercase-meta" style={{ width: 168 }}>Interpretación</span>
                </div>
                <div className="scroll-thin" style={{ maxHeight: 520, overflowY: 'auto' }}>
                  {cruce.entries.map((e) => (
                    e.meses.map((m, idx) => {
                      const prev = idx > 0 ? e.meses[idx - 1] : null;
                      const dF = prev && prev.fact > 0 ? ((m.fact - prev.fact) / prev.fact) * 100 : null;
                      const dC = prev && prev.cant > 0 ? ((m.cant - prev.cant) / prev.cant) * 100 : null;
                      const interp = interpretar(dF, dC);
                      return (
                        <div key={e.key + '-' + m.mk} className="flex items-center" style={{ gap: 10, padding: '7px 18px', borderTop: idx === 0 ? '1px solid var(--line)' : '1px solid var(--line-2)' }}>
                          <span className="truncate" style={{ width: 150, fontSize: 12.5, color: idx === 0 ? 'var(--ink)' : 'var(--faded)', fontWeight: idx === 0 ? 600 : 400 }} title={e.key}>{idx === 0 ? e.key : ''}</span>
                          <span style={{ width: 70, fontSize: 12, color: 'var(--ink-2)' }}>{mesLabelK(m.mk)}</span>
                          <span className="tabular flex-1" style={{ textAlign: 'right', fontSize: 12.5, color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(m.fact)}</span>
                          <span style={{ width: 64, textAlign: 'right' }}><Delta v={dF} /></span>
                          <span className="tabular" style={{ width: 70, textAlign: 'right', fontSize: 12.5, color: 'var(--ink-2)' }}>{fmtInt(m.cant)}</span>
                          <span style={{ width: 56, textAlign: 'right' }}><Delta v={dC} /></span>
                          <span style={{ width: 168 }}>
                            {interp ? (
                              <span className="inline-flex items-center" style={{ gap: 4, padding: '2px 7px', borderRadius: 4, fontSize: 10.5, fontWeight: 600, background: TONE[interp.tone].bg, color: TONE[interp.tone].c, border: `1px solid ${TONE[interp.tone].ln}` }}>
                                {interp.label}
                              </span>
                            ) : (
                              <span style={{ fontSize: 11, color: 'var(--faded)' }}>—</span>
                            )}
                          </span>
                        </div>
                      );
                    })
                  ))}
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

const Delta = ({ v }: { v: number | null }) => {
  if (v === null) return <span style={{ fontSize: 11, color: 'var(--faded)' }}>—</span>;
  const up = v > 0.05, down = v < -0.05;
  const c = up ? 'var(--positive)' : down ? 'var(--negative)' : 'var(--muted)';
  return (
    <span className="inline-flex items-center tabular" style={{ gap: 2, fontSize: 11, fontWeight: 600, color: c }}>
      <Icon name={up ? 'trending-up' : down ? 'trending-down' : 'minus'} size={10} strokeWidth={2.2} />
      {v > 0 ? '+' : ''}{v.toFixed(0)}%
    </span>
  );
};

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
