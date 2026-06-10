import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { fmtAR } from '../lib/format';
import { MES_CORTOS } from '../store/historial';
import { useLiveData } from '../store/liveData';
import {
  getFacturacionMensual, FacturacionMensualRow, guardarFacturacionMensual,
  getMesesFacturados, MesFacturadoRow, eliminarFacturacionMes,
} from '../lib/repository';
import { procesarFacturadoPeriodo, FacturadoPeriodoResult } from '../lib/sync';

type Dimension = 'localidad' | 'veterinario' | 'viajante';
type Vista = 'mes' | 'anio';

const isoHoy = () => new Date();
const isoStr = (d: Date) => d.toISOString().slice(0, 10);
const primerDiaMes = () => { const d = isoHoy(); return isoStr(new Date(d.getFullYear(), d.getMonth(), 1)); };
const ultimoDiaMes = () => { const d = isoHoy(); return isoStr(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const mesLabelK = (k: number) => `${MES_CORTOS[(k % 100) - 1]} ${Math.floor(k / 100)}`;

/** Un período (mes o año) con su facturado, para la tabla de comparación. */
interface PeriodoComp { pk: number; label: string; sub: string | null; fact: number }
interface EntradaComp { key: string; total: number; periodos: PeriodoComp[] }

export const Produccion = () => {
  const veterinarios = useLiveData((s) => s.veterinarios);

  // ── Módulo 1: facturado por período ──
  const [desde, setDesde] = useState(primerDiaMes());
  const [hasta, setHasta] = useState(ultimoDiaMes());
  const [procesando, setProcesando] = useState(false);
  const [resultado, setResultado] = useState<FacturadoPeriodoResult | null>(null);
  const [guardado, setGuardado] = useState<string | null>(null);
  const [dim, setDim] = useState<Dimension>('localidad');

  // ── Módulo 2: comparación entre períodos ──
  const [vista, setVista] = useState<Vista>('mes');

  // ── Datos guardados ──
  const [facturacion, setFacturacion] = useState<FacturacionMensualRow[]>([]);
  const [mesesGuardados, setMesesGuardados] = useState<MesFacturadoRow[]>([]);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);

  const recargar = () => {
    getFacturacionMensual().then(setFacturacion).catch(() => {});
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

  // ── Comparación: facturado por (entidad, período) con variación vs anterior ──
  const comparacion = useMemo<EntradaComp[] | null>(() => {
    if (facturacion.length === 0) return null;
    const fmKey = (a: number, m: number) => a * 100 + m;
    const months = [...new Set(facturacion.map((r) => fmKey(r.anio, r.mes)))].sort((a, b) => a - b);

    const vetById = new Map<number, { loc: string; via: string; nom: string }>();
    for (const v of veterinarios) {
      vetById.set(v.id, { loc: v.localidad || '(sin localidad)', via: v.viajante || '(sin viajante)', nom: v.nombre });
    }
    const keyOf = (i: { loc: string; via: string; nom: string }) =>
      dim === 'localidad' ? i.loc : dim === 'viajante' ? i.via : i.nom;

    // Facturado por (entidad, mes guardado).
    const fac = new Map<string, Map<number, number>>();
    for (const r of facturacion) {
      const vi = vetById.get(r.veterinario_id); if (!vi) continue;
      const key = keyOf(vi);
      let inner = fac.get(key); if (!inner) { inner = new Map(); fac.set(key, inner); }
      const mk = fmKey(r.anio, r.mes);
      inner.set(mk, (inner.get(mk) || 0) + r.facturado);
    }

    const entries: EntradaComp[] = [];
    for (const [key, inner] of fac) {
      let periodos: PeriodoComp[];
      if (vista === 'mes') {
        // Desde el primer mes con facturación de esta entidad. Los meses
        // guardados posteriores sin facturación cuentan como $0: para el caso
        // de uso (detectar caída de una localidad) un cero es el dato, no un hueco.
        const desdeMk = months.find((mk) => (inner.get(mk) || 0) > 0);
        if (desdeMk === undefined) continue;
        periodos = months.filter((mk) => mk >= desdeMk)
          .map((mk) => ({ pk: mk, label: mesLabelK(mk), sub: null, fact: inner.get(mk) || 0 }));
      } else {
        // Por año: suma de los meses guardados. Se anota cuántos meses tiene
        // cada año para no comparar un año completo contra uno a medio cargar.
        const mesesPorAnio = new Map<number, number>();
        const factPorAnio = new Map<number, number>();
        for (const mk of months) {
          const a = Math.floor(mk / 100);
          mesesPorAnio.set(a, (mesesPorAnio.get(a) || 0) + 1);
          factPorAnio.set(a, (factPorAnio.get(a) || 0) + (inner.get(mk) || 0));
        }
        const anios = [...mesesPorAnio.keys()].sort((a, b) => a - b);
        const desdeA = anios.find((a) => (factPorAnio.get(a) || 0) > 0);
        if (desdeA === undefined) continue;
        periodos = anios.filter((a) => a >= desdeA).map((a) => {
          const n = mesesPorAnio.get(a) || 0;
          return { pk: a, label: String(a), sub: `${n} ${n === 1 ? 'mes' : 'meses'}`, fact: factPorAnio.get(a) || 0 };
        });
      }
      entries.push({ key, total: periodos.reduce((s, p) => s + p.fact, 0), periodos });
    }
    entries.sort((a, b) => b.total - a.total); // mayor facturado primero
    return entries;
  }, [facturacion, veterinarios, dim, vista]);

  const toggleBtn = (active: boolean): React.CSSProperties => ({
    height: 30, padding: '0 12px', borderRadius: 99,
    border: `1px solid ${active ? 'var(--brand)' : 'var(--line)'}`,
    background: active ? 'var(--brand-soft)' : 'var(--surface)',
    color: active ? 'var(--brand)' : 'var(--ink-2)',
    fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font-sans)',
  });

  const dims: Dimension[] = ['localidad', 'veterinario', 'viajante'];
  const dimToggle = (
    <div className="flex items-center" style={{ gap: 6 }}>
      {dims.map((d) => (
        <button key={d} onClick={() => setDim(d)} style={toggleBtn(dim === d)}>
          {d === 'localidad' ? 'Localidad' : d === 'veterinario' ? 'Veterinario' : 'Viajante'}
        </button>
      ))}
    </div>
  );

  const vistaToggle = (
    <div className="flex items-center" style={{ gap: 6 }}>
      {(['mes', 'anio'] as Vista[]).map((v) => (
        <button key={v} onClick={() => setVista(v)} style={toggleBtn(vista === v)}>
          {v === 'mes' ? 'Mes a mes' : 'Año a año'}
        </button>
      ))}
    </div>
  );

  return (
    <div>
      <PageHeader
        eyebrow="Facturación"
        title="Producción"
        subtitle="Facturado por mes a partir de los resúmenes de cuenta, por localidad, veterinario o viajante"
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

          {/* ── Módulo 2: comparación de facturación entre períodos ── */}
          <Card title="Comparación de facturación" eyebrow="Cuánto facturó cada uno en cada período y la variación contra el anterior">
            {!comparacion || comparacion.length === 0 ? (
              <Empty msg="Todavía no hay snapshots de facturación guardados. Procesá un mes arriba y guardá el snapshot; con dos o más meses aparecen las variaciones." />
            ) : (
              <>
                <div className="flex items-center" style={{ gap: 14, padding: '12px 18px 0', flexWrap: 'wrap' }}>
                  {dimToggle}
                  <div style={{ marginLeft: 'auto' }}>{vistaToggle}</div>
                </div>
                <div className="flex items-center" style={{ gap: 12, padding: '12px 18px 6px' }}>
                  <span className="uppercase-meta" style={{ width: 170 }}>{dim}</span>
                  <span className="uppercase-meta" style={{ width: 110 }}>{vista === 'mes' ? 'Mes' : 'Año'}</span>
                  <span className="uppercase-meta flex-1" style={{ textAlign: 'right' }}>Facturado</span>
                  <span className="uppercase-meta" style={{ width: 90, textAlign: 'right' }}>Δ vs anterior</span>
                </div>
                <div className="scroll-thin" style={{ maxHeight: 520, overflowY: 'auto' }}>
                  {comparacion.map((e) => (
                    e.periodos.map((p, idx) => {
                      const prev = idx > 0 ? e.periodos[idx - 1] : null;
                      const dF = prev && prev.fact > 0 ? ((p.fact - prev.fact) / prev.fact) * 100 : null;
                      return (
                        <div key={e.key + '-' + p.pk} className="flex items-center" style={{ gap: 12, padding: '7px 18px', borderTop: idx === 0 ? '1px solid var(--line)' : '1px solid var(--line-2)' }}>
                          <span className="truncate" style={{ width: 170, fontSize: 12.5, color: idx === 0 ? 'var(--ink)' : 'var(--faded)', fontWeight: idx === 0 ? 600 : 400 }} title={e.key}>{idx === 0 ? e.key : ''}</span>
                          <span style={{ width: 110, fontSize: 12, color: 'var(--ink-2)' }}>
                            {p.label}
                            {p.sub && <span style={{ marginLeft: 5, fontSize: 10.5, color: 'var(--faded)' }}>({p.sub})</span>}
                          </span>
                          <span className="tabular flex-1" style={{ textAlign: 'right', fontSize: 12.5, color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(p.fact)}</span>
                          <span style={{ width: 90, textAlign: 'right' }}><Delta v={dF} /></span>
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
