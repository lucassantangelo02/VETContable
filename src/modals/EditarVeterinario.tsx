import { useEffect, useState } from 'react';
import { Modal } from '../components/Modal';
import { Icon } from '../components/Icon';
import { VetRow, ViajanteRow } from '../lib/repository';

interface EditarVeterinarioProps {
  open: boolean;
  onClose: () => void;
  vet: VetRow | null;
  viajantes: ViajanteRow[];
  onSave: (data: {
    nombre: string;
    viajante: string;
    saldoInicial: number;
    moroso: boolean;
    localidad: string;
  }) => Promise<void>;
}

/**
 * Modal "Editar veterinario" rediseñado.
 * La lógica de inicialización, validación, guardado y error es IDÉNTICA al original.
 */
export const EditarVeterinarioModal = ({
  open, onClose, vet, viajantes, onSave,
}: EditarVeterinarioProps) => {
  const [nombre, setNombre] = useState('');
  const [viajante, setViajante] = useState('');
  const [viajanteCustom, setViajanteCustom] = useState('');
  const [localidad, setLocalidad] = useState('');
  const [saldo, setSaldo] = useState('0');
  const [moroso, setMoroso] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && vet) {
      setNombre(vet.nombre);
      setLocalidad(vet.localidad || '');
      setSaldo(String(vet.saldo_inicial));
      setMoroso(vet.moroso === 1);
      setError(null);

      const viajanteNames = viajantes.map((v) => v.nombre);
      if (vet.viajante && viajanteNames.includes(vet.viajante)) {
        setViajante(vet.viajante);
        setViajanteCustom('');
      } else {
        setViajante('__custom__');
        setViajanteCustom(vet.viajante || '');
      }
    }
  }, [open, vet, viajantes]);

  const handleSave = async () => {
    setError(null);
    const v = viajante === '__custom__' ? viajanteCustom.trim().toUpperCase() : viajante;
    const n = nombre.trim().toUpperCase();
    if (!v) return setError('Elegí o ingresá un viajante.');
    if (!n) return setError('El nombre no puede estar vacío.');

    setSaving(true);
    try {
      await onSave({
        nombre: n,
        viajante: v,
        saldoInicial: parseFloat(saldo) || 0,
        moroso,
        localidad: localidad.trim(),
      });
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  if (!vet) return null;

  return (
    <Modal open={open} onClose={onClose} width={520}>
      <div
        className="flex items-start"
        style={{
          padding: '16px 22px',
          borderBottom: '1px solid var(--line)',
          background: 'var(--surface)',
          gap: 12,
        }}
      >
        <span
          className="flex items-center justify-center shrink-0"
          style={{
            width: 32, height: 32, borderRadius: 8,
            background: 'var(--brand-soft)', color: 'var(--brand)',
            border: '1px solid var(--brand-line)',
            marginTop: 2,
          }}
        >
          <Icon name="pencil" size={14} strokeWidth={1.9} />
        </span>
        <div>
          <div className="uppercase-meta">Editar · Veterinarios</div>
          <div
            style={{
              fontSize: 16, fontWeight: 600, color: 'var(--ink)',
              letterSpacing: '-0.01em', marginTop: 1,
            }}
          >
            Veterinario
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
            Modificá los datos. El cambio se guarda en la base local.
          </div>
        </div>
      </div>

      <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Field label="Nombre del veterinario *">
          <input
            type="text"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className="vc-input"
          />
        </Field>

        <Field label="Viajante *">
          <select
            value={viajante}
            onChange={(e) => setViajante(e.target.value)}
            style={{
              width: '100%',
              height: 38, padding: '0 30px 0 12px',
              background: `var(--surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%236C7384' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E") no-repeat right 12px center`,
              backgroundSize: '10px 10px',
              border: '1px solid var(--line)',
              borderRadius: 'var(--r)',
              fontSize: 13, color: 'var(--ink)',
              fontFamily: 'var(--font-sans)',
              appearance: 'none',
              cursor: 'pointer',
            }}
          >
            <option value="">Elegir viajante…</option>
            {viajantes.map((v) => <option key={v.id} value={v.nombre}>{v.nombre}</option>)}
            <option value="__custom__">+ Nuevo viajante…</option>
          </select>
          {viajante === '__custom__' && (
            <input
              type="text"
              value={viajanteCustom}
              onChange={(e) => setViajanteCustom(e.target.value)}
              placeholder="Nombre del viajante nuevo"
              className="vc-input"
              style={{ marginTop: 8 }}
            />
          )}
        </Field>

        <Field label="Localidad">
          <input
            type="text"
            value={localidad}
            onChange={(e) => setLocalidad(e.target.value)}
            placeholder="Ej: 9 de Julio (opcional)"
            className="vc-input"
          />
        </Field>

        <Field label="Saldo inicial ($)">
          <input
            type="number"
            value={saldo}
            onChange={(e) => setSaldo(e.target.value)}
            className="vc-input tabular"
          />
        </Field>

        <label
          className="flex items-center cursor-pointer"
          style={{ gap: 10, padding: '6px 0' }}
        >
          <input
            type="checkbox"
            checked={moroso}
            onChange={(e) => setMoroso(e.target.checked)}
            style={{ width: 15, height: 15, accentColor: 'var(--negative)' }}
          />
          <span style={{ fontSize: 12.5, color: 'var(--ink-2)', fontWeight: 500 }}>
            Marcar como <strong style={{ color: 'var(--negative)' }}>moroso</strong>
            <span style={{ fontWeight: 400, color: 'var(--muted)' }}> (no entra en cálculos de efectividad)</span>
          </span>
        </label>

        {error && (
          <div
            style={{
              background: 'var(--negative-bg)',
              color: 'var(--negative)',
              border: '1px solid var(--negative-line)',
              borderRadius: 6, padding: '7px 10px',
              fontSize: 12, fontWeight: 500,
            }}
          >
            {error}
          </div>
        )}
      </div>

      <div
        className="flex items-center justify-end"
        style={{
          padding: '12px 22px',
          background: 'var(--surface-2)',
          borderTop: '1px solid var(--line)',
          gap: 8,
        }}
      >
        <button onClick={onClose} disabled={saving} className="vc-btn-ghost">
          Cancelar
        </button>
        <button onClick={handleSave} disabled={saving} className="vc-btn-primary">
          {saving ? (
            <>
              <Icon name="loader" size={12} style={{ animation: 'vc-spin 0.8s linear infinite' }} />
              Guardando…
            </>
          ) : (
            <>
              <Icon name="check" size={12} strokeWidth={2.4} /> Guardar cambios
            </>
          )}
        </button>
      </div>
    </Modal>
  );
};

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <label className="uppercase-meta" style={{ display: 'block', marginBottom: 5 }}>{label}</label>
    {children}
  </div>
);
