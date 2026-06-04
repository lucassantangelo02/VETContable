import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { useLiveData } from '../store/liveData';
import { fmtAR } from '../lib/format';
import { AgregarVeterinarioModal } from '../modals/AgregarVeterinario';
import { addVeterinario, addViajante, DuplicadoRow, DiscrepanciaRow } from '../lib/repository';

type Tone = 'negative' | 'attention' | 'brand';
const TONES: Record<Tone, { color: string; bg: string; line: string }> = {
  negative:  { color: 'var(--negative)',  bg: 'var(--negative-bg)',  line: 'var(--negative-line)' },
  attention: { color: 'var(--attention)', bg: 'var(--attention-bg)', line: 'var(--attention-line)' },
  brand:     { color: 'var(--brand)',     bg: 'var(--brand-soft)',   line: 'var(--brand-line)' },
};

/**
 * Faltantes rediseñado:
 *  - 2x2 grid de tarjetas con left-rail de color tono semántico
 *  - Sin headers pastel-pintados; tipografía sobria
 *  - Mantiene exactamente los handlers y data fetching
 */
export const Faltantes = () => {
  const desconocidos = useLiveData((s) => s.desconocidos);
  const faltantes = useLiveData((s) => s.faltantes);
  const discrepancias = useLiveData((s) => s.discrepancias);
  const duplicadosResumen = useLiveData((s) => s.duplicadosResumen);
  const duplicadosPagos = useLiveData((s) => s.duplicadosPagos);
  const viajantesDb = useLiveData((s) => s.viajantes);
  const refreshLive = useLiveData((s) => s.refresh);

  // Modal de agregar veterinario, con nombre opcional precargado
  const [agregarOpen, setAgregarOpen] = useState(false);
  const [nombrePrecargado, setNombrePrecargado] = useState<string | undefined>(undefined);

  const handleAgregarDesdeDesconocido = (nombre: string) => {
    setNombrePrecargado(nombre);
    setAgregarOpen(true);
  };

  const handleSave = async (data: { viajante: string; veterinario: string; saldo: number; localidad: string }) => {
    const viajanteId = await addViajante(data.viajante);
    const result = await addVeterinario({
      nombre: data.veterinario,
      viajanteId,
      saldoInicial: data.saldo,
      localidad: data.localidad,
    });
    if (!result.ok) {
      alert(result.error || 'No se pudo agregar el veterinario.');
      return;
    }
    await refreshLive();
  };

  return (
    <div>
      <PageHeader
        eyebrow="Control de calidad"
        title="Faltantes y duplicados"
        subtitle="Veterinarios sin resumen, sin viajante asignado, y archivos duplicados"
        breadcrumb="Faltantes"
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <div
          className="grid"
          style={{ gridTemplateColumns: '1fr 1fr', gap: 14 }}
        >
          <Section
            tone="negative"
            icon="user-x"
            title="Sin viajante asignado"
            subtitle={`${desconocidos.length} aparece${desconocidos.length === 1 ? '' : 'n'} en pagos pero no están registrados`}
            count={desconocidos.length}
          >
            <ScrollList empty={desconocidos.length === 0} emptyMsg="Todos los pagos imputados">
              {desconocidos.map((d, i) => (
                <li
                  key={d.id}
                  className="flex items-center"
                  style={{
                    gap: 10,
                    padding: '11px 16px',
                    borderBottom: i === desconocidos.length - 1 ? 'none' : '1px solid var(--line-2)',
                    transition: 'background 100ms ease',
                    animation: `vc-softIn .2s ${Math.min(i, 10) * 0.025}s cubic-bezier(0.16,1,0.3,1) both`,
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <StatusDot color="var(--negative)" />
                  <div className="flex-1 min-w-0">
                    <div
                      className="truncate"
                      style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)' }}
                    >
                      {d.nombre}
                    </div>
                    <div className="tabular" style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 1 }}>
                      Pagó <span style={{ color: 'var(--positive)', fontWeight: 600 }}>{fmtAR(d.pagado)}</span>
                      {d.deuda > 0 && (
                        <> · debe <span style={{ color: 'var(--negative)', fontWeight: 600 }}>{fmtAR(d.deuda)}</span></>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => handleAgregarDesdeDesconocido(d.nombre)}
                    className="vc-btn-ghost shrink-0"
                    style={{ height: 28, padding: '0 9px', fontSize: 11 }}
                  >
                    <Icon name="plus" size={11} strokeWidth={2.4} />
                    Agregar
                  </button>
                </li>
              ))}
            </ScrollList>
          </Section>

          <Section
            tone="attention"
            icon="file-question"
            title="Sin resumen"
            subtitle={`${faltantes.length} registrados pero sin resumen subido`}
            count={faltantes.length}
          >
            <ScrollList empty={faltantes.length === 0} emptyMsg="Todos tienen resumen">
              {faltantes.map((f, i) => (
                <li
                  key={f.id}
                  className="flex items-center"
                  style={{
                    gap: 10,
                    padding: '11px 16px',
                    borderBottom: i === faltantes.length - 1 ? 'none' : '1px solid var(--line-2)',
                    transition: 'background 100ms ease',
                    animation: `vc-softIn .2s ${Math.min(i, 10) * 0.025}s cubic-bezier(0.16,1,0.3,1) both`,
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <StatusDot color="var(--attention)" />
                  <div className="flex-1 min-w-0">
                    <div
                      className="truncate"
                      style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--ink)' }}
                    >
                      {f.nombre}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                      {f.viajante || 'sin viajante'}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: '2px 7px',
                      borderRadius: 4,
                      fontSize: 10, fontWeight: 600,
                      textTransform: 'uppercase', letterSpacing: '0.04em',
                      background: 'var(--attention-bg)',
                      color: 'var(--attention)',
                      border: '1px solid var(--attention-line)',
                    }}
                  >
                    Sin resumen
                  </span>
                </li>
              ))}
            </ScrollList>
          </Section>

          <Section
            tone="negative"
            icon="copy"
            title="Resúmenes duplicados"
            subtitle={`${duplicadosResumen.length} cliente${duplicadosResumen.length === 1 ? '' : 's'} aparece${duplicadosResumen.length === 1 ? '' : 'n'} en más de un archivo`}
            count={duplicadosResumen.length}
          >
            <ScrollList empty={duplicadosResumen.length === 0} emptyMsg="Sin duplicados">
              {duplicadosResumen.map((d, i) => (
                <DupRow key={d.id} d={d} i={i} count={duplicadosResumen.length} color="var(--negative)" />
              ))}
            </ScrollList>
          </Section>

          <Section
            tone="brand"
            icon="banknote"
            title="Pagos duplicados"
            subtitle={`${duplicadosPagos.length} cliente${duplicadosPagos.length === 1 ? '' : 's'} aparece${duplicadosPagos.length === 1 ? '' : 'n'} en más de un archivo de pagos`}
            count={duplicadosPagos.length}
          >
            <ScrollList empty={duplicadosPagos.length === 0} emptyMsg="Sin duplicados">
              {duplicadosPagos.map((d, i) => (
                <DupRow key={d.id} d={d} i={i} count={duplicadosPagos.length} color="var(--brand)" />
              ))}
            </ScrollList>
          </Section>

          <Section
            tone="attention"
            icon="alert-triangle"
            title="Discrepancias de resumen"
            subtitle={`${discrepancias.length} cliente${discrepancias.length === 1 ? '' : 's'} donde el total calculado no coincide con el del archivo`}
            count={discrepancias.length}
          >
            <ScrollList empty={discrepancias.length === 0} emptyMsg="Todos los resúmenes cuadran">
              {discrepancias.map((d, i) => (
                <li
                  key={d.id}
                  style={{
                    padding: '11px 16px',
                    borderBottom: i === discrepancias.length - 1 ? 'none' : '1px solid var(--line-2)',
                    transition: 'background 100ms ease',
                    animation: `vc-softIn .2s ${Math.min(i, 10) * 0.025}s cubic-bezier(0.16,1,0.3,1) both`,
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <div className="flex items-start" style={{ gap: 10 }}>
                    <StatusDot color="var(--attention)" />
                    <div className="flex-1 min-w-0">
                      <div className="truncate" style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)' }}>
                        {d.veterinario}
                      </div>
                      <div className="tabular" style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}>
                        Calculado <span style={{ color: 'var(--ink-2)', fontWeight: 600 }}>{fmtAR(d.calculado)}</span>
                        {' · '}archivo <span style={{ color: 'var(--ink-2)', fontWeight: 600 }}>{fmtAR(d.archivo)}</span>
                      </div>
                    </div>
                    <span
                      className="tabular shrink-0"
                      style={{
                        padding: '2px 7px', borderRadius: 4,
                        fontSize: 10.5, fontWeight: 700,
                        background: 'var(--attention-bg)', color: 'var(--attention)',
                        border: '1px solid var(--attention-line)',
                      }}
                      title="Diferencia entre lo calculado y el total del archivo"
                    >
                      {fmtAR(d.diferencia)}
                    </span>
                  </div>
                </li>
              ))}
            </ScrollList>
          </Section>
        </div>
      </div>

      <AgregarVeterinarioModal
        open={agregarOpen}
        onClose={() => { setAgregarOpen(false); setNombrePrecargado(undefined); }}
        onSave={handleSave}
        viajantes={viajantesDb.map((v) => v.nombre).sort()}
        veterinarioPrefill={nombrePrecargado}
      />
    </div>
  );
};

/* ───── Subcomponentes ───── */

const Section = ({
  title, subtitle, icon, tone, count, children,
}: {
  title: string; subtitle: string; icon: string;
  tone: Tone; count: number; children: React.ReactNode;
}) => {
  const t = TONES[tone];
  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 14,
        overflow: 'hidden',
        boxShadow: 'var(--shadow-card)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        className="flex items-center"
        style={{ gap: 12, padding: '14px 16px', borderBottom: '1px solid var(--line-2)' }}
      >
        <span
          className="flex items-center justify-center shrink-0"
          style={{
            width: 32, height: 32, borderRadius: 8,
            background: t.bg, color: t.color,
            border: `1px solid ${t.line}`,
          }}
        >
          <Icon name={icon} size={14} strokeWidth={1.9} />
        </span>
        <div className="flex-1 min-w-0">
          <div
            className="flex items-center"
            style={{ gap: 8 }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{title}</div>
            <span
              className="tabular"
              style={{
                fontSize: 10.5, fontWeight: 700,
                padding: '1px 7px', borderRadius: 99,
                background: t.bg, color: t.color,
                border: `1px solid ${t.line}`,
                letterSpacing: 0,
              }}
            >
              {count}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 1 }}>{subtitle}</div>
        </div>
      </div>
      {children}
    </div>
  );
};

const ScrollList = ({
  empty, emptyMsg, children,
}: { empty: boolean; emptyMsg: string; children: React.ReactNode }) => {
  if (empty) {
    return (
      <div
        className="text-center"
        style={{
          padding: '36px 18px',
          color: 'var(--positive)',
          fontSize: 12, fontWeight: 500,
        }}
      >
        <span className="inline-flex items-center" style={{ gap: 6 }}>
          <Icon name="check-circle-2" size={13} strokeWidth={2} />
          {emptyMsg}
        </span>
      </div>
    );
  }
  return (
    <ul
      className="scroll-thin"
      style={{
        listStyle: 'none', margin: 0, padding: 0,
        maxHeight: 280, overflowY: 'auto',
      }}
    >
      {children}
    </ul>
  );
};

const StatusDot = ({ color }: { color: string }) => (
  <span
    style={{
      width: 6, height: 6, borderRadius: 99,
      background: color, flexShrink: 0,
    }}
  />
);

const DupRow = ({ d, i, count, color }: { d: DuplicadoRow; i: number; count: number; color: string }) => (
  <li
    style={{
      padding: '11px 16px',
      borderBottom: i === count - 1 ? 'none' : '1px solid var(--line-2)',
      transition: 'background 100ms ease',
      animation: `vc-softIn .2s ${Math.min(i, 10) * 0.025}s cubic-bezier(0.16,1,0.3,1) both`,
    }}
    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
  >
    <div className="flex items-start" style={{ gap: 10 }}>
      <span
        style={{
          width: 6, height: 6, borderRadius: 99,
          background: color, flexShrink: 0, marginTop: 5,
        }}
      />
      <div className="flex-1 min-w-0">
        <div
          className="truncate"
          style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)' }}
        >
          {d.descripcion}
        </div>
        {d.detalles && (
          <div
            className="tabular truncate"
            style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}
            title={d.detalles}
          >
            {d.detalles}
          </div>
        )}
      </div>
    </div>
  </li>
);
