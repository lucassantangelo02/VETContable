import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../components/Modal';
import { Icon } from '../components/Icon';
import { fmtAR } from '../lib/format';
import { addPagoManual, getPagoManualCountByVet, VetRow } from '../lib/repository';

interface AgregarPagoManualProps {
  open: boolean;
  onClose: () => void;
  veterinarios: VetRow[];
  /** Se llama después de guardar con éxito para que la página refresque los datos. */
  onSaved: () => Promise<void> | void;
}

/**
 * Modal "Agregar pago manual".
 *
 * Flujo pedido:
 *   1. Elegís el veterinario (lista filtrable con lupita para buscar rápido).
 *   2. Al elegirlo, al lado aparece automáticamente su viajante asociado.
 *   3. Cargás el monto pagado.
 *   4. Si ese veterinario ya tiene un pago manual cargado, aparece un aviso
 *      ("este veterinario ya tiene un pago hecho") — no bloquea, sólo avisa.
 *
 * El pago se guarda en `pagos_manuales` y se suma al `pagado` del resumen, de
 * forma que sobrevive a las sincronizaciones con Drive (que recalculan el
 * pagado desde los archivos).
 */
export const AgregarPagoManualModal = ({
  open, onClose, veterinarios, onSaved,
}: AgregarPagoManualProps) => {
  const [search, setSearch] = useState('');
  const [vetId, setVetId] = useState<number | null>(null);
  const [monto, setMonto] = useState('');
  const [nota, setNota] = useState('');
  const [yaTienePago, setYaTienePago] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const vetSeleccionado = useMemo(
    () => veterinarios.find((v) => v.id === vetId) || null,
    [veterinarios, vetId]
  );

  // Lista filtrada por el buscador. Limitamos a 50 para no renderizar 248 filas.
  const sugerencias = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = q
      ? veterinarios.filter((v) => v.nombre.toLowerCase().includes(q))
      : veterinarios;
    return base.slice(0, 50);
  }, [veterinarios, search]);

  // Reset al abrir/cerrar
  useEffect(() => {
    if (open) {
      setSearch('');
      setVetId(null);
      setMonto('');
      setNota('');
      setYaTienePago(false);
      setError(null);
      setSuccess(null);
      // foco al buscador apenas abre
      setTimeout(() => searchRef.current?.focus(), 50);
    }
  }, [open]);

  const handleSelectVet = async (v: VetRow) => {
    setVetId(v.id);
    setSearch('');
    setError(null);
    // ¿Ya tiene un pago manual cargado? Avisamos (no bloqueamos).
    try {
      const count = await getPagoManualCountByVet(v.id);
      setYaTienePago(count > 0);
    } catch {
      setYaTienePago(false);
    }
  };

  const handleGuardar = async () => {
    setError(null);
    if (!vetSeleccionado) return setError('Elegí un veterinario.');
    // El input es type="number": el valor ya viene normalizado con punto
    // decimal y sin separadores de miles.
    const montoNum = parseFloat(monto);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      return setError('Ingresá un monto válido mayor a cero.');
    }

    setSaving(true);
    try {
      const r = await addPagoManual(vetSeleccionado.id, montoNum, nota);
      if (!r.ok) {
        setError(r.error || 'No se pudo guardar el pago.');
        return;
      }
      await onSaved();
      setSuccess(`✓ Pago de ${fmtAR(montoNum)} registrado para ${vetSeleccionado.nombre}.`);
      // Dejamos el cartel un momento y cerramos
      setTimeout(() => { setSuccess(null); onClose(); }, 1200);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={saving ? () => {} : onClose} width={480}>
      {/* Header */}
      <div
        className="flex items-start justify-between"
        style={{
          padding: '16px 22px',
          borderBottom: '1px solid var(--line)',
          background: 'var(--surface)',
          gap: 12,
        }}
      >
        <div className="flex items-start" style={{ gap: 12 }}>
          <span
            className="flex items-center justify-center shrink-0"
            style={{
              width: 32, height: 32, borderRadius: 8,
              background: 'var(--brand-soft)', color: 'var(--brand)',
              border: '1px solid var(--brand-line)', marginTop: 2,
            }}
          >
            <Icon name="hand-coins" size={14} strokeWidth={1.9} />
          </span>
          <div>
            <div className="uppercase-meta">Cobranzas</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--ink)', letterSpacing: '-0.01em', marginTop: 1 }}>
              Agregar pago manual
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
              Para pagos que no vienen en los archivos de Drive.
            </div>
          </div>
        </div>
        <button
          onClick={onClose}
          disabled={saving}
          style={{
            width: 30, height: 30, border: '1px solid var(--line)',
            background: 'var(--surface)', borderRadius: 6,
            color: 'var(--muted)', cursor: saving ? 'default' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}
        >
          <Icon name="x" size={14} />
        </button>
      </div>

      {/* Cuerpo */}
      <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Selección de veterinario */}
        <div>
          <label className="uppercase-meta" style={{ display: 'block', marginBottom: 5 }}>
            Veterinario *
          </label>

          {vetSeleccionado ? (
            // Vet elegido: mostramos nombre + viajante automático + botón cambiar
            <div
              className="flex items-center"
              style={{
                gap: 10, padding: '10px 12px',
                background: 'var(--surface-2)', border: '1px solid var(--line)',
                borderRadius: 'var(--r)',
              }}
            >
              <div className="flex-1 min-w-0">
                <div className="truncate" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink)' }}>
                  {vetSeleccionado.nombre}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 1 }}>
                  Viajante:{' '}
                  <span style={{ color: 'var(--ink-2)', fontWeight: 500 }}>
                    {vetSeleccionado.viajante || 'sin asignar'}
                  </span>
                </div>
              </div>
              <button
                onClick={() => { setVetId(null); setYaTienePago(false); setTimeout(() => searchRef.current?.focus(), 30); }}
                className="vc-btn-ghost"
                style={{ height: 30, fontSize: 12 }}
              >
                Cambiar
              </button>
            </div>
          ) : (
            <>
              {/* Buscador con lupita */}
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', pointerEvents: 'none' }}>
                  <Icon name="search" size={14} />
                </span>
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar veterinario…"
                  className="vc-input"
                  style={{ paddingLeft: 32 }}
                />
              </div>

              {/* Lista de sugerencias */}
              <div
                className="scroll-thin"
                style={{
                  marginTop: 8, maxHeight: 200, overflowY: 'auto',
                  border: '1px solid var(--line)', borderRadius: 'var(--r)',
                  background: 'var(--surface)',
                }}
              >
                {sugerencias.length === 0 ? (
                  <div style={{ padding: '14px 12px', fontSize: 12, color: 'var(--muted)', fontStyle: 'italic', textAlign: 'center' }}>
                    Sin veterinarios que coincidan.
                  </div>
                ) : (
                  sugerencias.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => handleSelectVet(v)}
                      className="w-full text-left"
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        gap: 10, padding: '8px 12px', border: 'none',
                        borderBottom: '1px solid var(--line-2)',
                        background: 'transparent', cursor: 'pointer',
                        fontFamily: 'var(--font-sans)',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <span className="truncate" style={{ fontSize: 12.5, color: 'var(--ink)', fontWeight: 500 }}>
                        {v.nombre}
                      </span>
                      <span className="shrink-0" style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {v.viajante || 'sin viajante'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </>
          )}
        </div>

        {/* Aviso de pago previo */}
        {yaTienePago && (
          <div
            className="flex items-start"
            style={{
              gap: 8, background: 'var(--attention-bg)', color: 'var(--attention)',
              border: '1px solid var(--attention-line)', borderRadius: 6, padding: '8px 10px',
              fontSize: 12, fontWeight: 500, lineHeight: 1.4,
            }}
          >
            <span style={{ marginTop: 1, flexShrink: 0 }}>
              <Icon name="alert-triangle" size={13} strokeWidth={2.1} />
            </span>
            <span>Este veterinario ya tiene un pago manual cargado. Revisá que no estés duplicando antes de guardar.</span>
          </div>
        )}

        {/* Monto */}
        <div>
          <label className="uppercase-meta" style={{ display: 'block', marginBottom: 5 }}>
            Monto pagado ($) *
          </label>
          <input
            type="number"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="0,00"
            min={0}
            step={0.01}
            className="vc-input tabular"
            disabled={!vetSeleccionado}
          />
        </div>

        {/* Nota opcional */}
        <div>
          <label className="uppercase-meta" style={{ display: 'block', marginBottom: 5 }}>
            Nota (opcional)
          </label>
          <input
            type="text"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Ej: pago en efectivo, transferencia…"
            className="vc-input"
            disabled={!vetSeleccionado}
          />
        </div>

        {error && (
          <div style={{ background: 'var(--negative-bg)', color: 'var(--negative)', border: '1px solid var(--negative-line)', borderRadius: 6, padding: '7px 10px', fontSize: 12, fontWeight: 500 }}>
            {error}
          </div>
        )}
        {success && (
          <div style={{ background: 'var(--positive-bg)', color: 'var(--positive)', border: '1px solid var(--positive-line)', borderRadius: 6, padding: '7px 10px', fontSize: 12, fontWeight: 500 }}>
            {success}
          </div>
        )}
      </div>

      {/* Footer */}
      <div
        className="flex items-center justify-end"
        style={{ padding: '12px 22px', background: 'var(--surface-2)', borderTop: '1px solid var(--line)', gap: 8 }}
      >
        <button onClick={onClose} disabled={saving} className="vc-btn-ghost">Cancelar</button>
        <button onClick={handleGuardar} disabled={saving || !vetSeleccionado} className="vc-btn-primary">
          {saving ? (
            <><Icon name="loader" size={12} style={{ animation: 'vc-spin 0.8s linear infinite' }} /> Guardando…</>
          ) : (
            <><Icon name="check" size={12} strokeWidth={2.4} /> Registrar pago</>
          )}
        </button>
      </div>
    </Modal>
  );
};
