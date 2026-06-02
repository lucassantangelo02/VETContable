import { useEffect, useState } from 'react';
import { Modal } from '../components/Modal';
import { Icon } from '../components/Icon';

interface AgregarVeterinarioProps {
  open: boolean;
  onClose: () => void;
  onSave: (data: { viajante: string; veterinario: string; saldo: number; localidad: string }) => void;
  viajantes: string[];
  /** Si se provee, el campo "veterinario" arranca con este valor (para flujo "Agregar al maestro" desde Faltantes). */
  veterinarioPrefill?: string;
}

/**
 * Modal "Agregar veterinario" rediseñado:
 *  - Header con eyebrow + título sans (no serif italic)
 *  - Campos con label uppercase-meta arriba
 *  - Footer paper-warm con cancelar (ghost) + guardar (primary)
 *  - Lógica de prefill, validación y contador de sesión IDÉNTICA
 */
export const AgregarVeterinarioModal = ({
  open, onClose, onSave, viajantes, veterinarioPrefill,
}: AgregarVeterinarioProps) => {
  const [viajante, setViajante] = useState('');
  const [viajanteCustom, setViajanteCustom] = useState('');
  const [veterinario, setVeterinario] = useState('');
  const [localidad, setLocalidad] = useState('');
  const [saldo, setSaldo] = useState('0');
  const [agregadosEnSesion, setAgregadosEnSesion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open && veterinarioPrefill) {
      setVeterinario(veterinarioPrefill.toUpperCase());
    }
  }, [open, veterinarioPrefill]);

  const reset = () => {
    setVeterinario('');
    setLocalidad('');
    setSaldo('0');
    setError(null);
  };

  const close = () => {
    reset();
    setViajante('');
    setViajanteCustom('');
    setAgregadosEnSesion(0);
    setSuccess(null);
    onClose();
  };

  const handleSave = () => {
    setError(null);
    const v = viajanteCustom.trim() || viajante.trim();
    const vet = veterinario.trim().toUpperCase();
    if (!v) return setError('Seleccioná o escribí un viajante.');
    if (!vet) return setError('Ingresá el nombre del veterinario.');
    onSave({ viajante: v, veterinario: vet, saldo: parseFloat(saldo) || 0, localidad: localidad.trim() });
    setAgregadosEnSesion((n) => n + 1);
    setSuccess(`✓ ${vet} agregado. Ya podés cargar el siguiente.`);
    reset();
    setTimeout(() => setSuccess(null), 2500);
  };

  return (
    <Modal open={open} onClose={close} width={460}>
      <ModalHeader
        eyebrow="Veterinarios"
        title="Agregar veterinario"
        subtitle="Nueva entrada en la lista"
        icon="user-plus"
        onClose={close}
      />

      <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Field label="Viajante">
          <Select value={viajante} onChange={setViajante}>
            <option value="">— Seleccionar —</option>
            {viajantes.map((v) => <option key={v} value={v}>{v}</option>)}
          </Select>
          <Hint>Si no aparece, escribilo abajo.</Hint>
        </Field>

        <Field label="O nuevo viajante (opcional)">
          <Input
            value={viajanteCustom}
            onChange={setViajanteCustom}
            placeholder="Ingrese el viajante"
          />
        </Field>

        <Field label="Nombre del veterinario *">
          <Input
            value={veterinario}
            onChange={setVeterinario}
            placeholder="Ingrese el veterinario"
          />
        </Field>

        <Field label="Localidad">
          <Input
            value={localidad}
            onChange={setLocalidad}
            placeholder="Ej: 9 de Julio (opcional)"
          />
          <Hint>Se puede completar más tarde desde la edición.</Hint>
        </Field>

        <Field label="Saldo inicial ($)">
          <Input
            type="number"
            value={saldo}
            onChange={setSaldo}
            min={0}
            step={0.01}
          />
        </Field>

        {error && <Notice tone="negative">{error}</Notice>}
        {success && <Notice tone="positive">{success}</Notice>}
      </div>

      <ModalFooter>
        <button onClick={close} className="vc-btn-ghost">
          {agregadosEnSesion > 0
            ? `Cerrar (${agregadosEnSesion} agregado${agregadosEnSesion > 1 ? 's' : ''})`
            : 'Cancelar'}
        </button>
        <button onClick={handleSave} className="vc-btn-primary">
          <Icon name="check" size={12} strokeWidth={2.4} /> Guardar
        </button>
      </ModalFooter>
    </Modal>
  );
};

/* ───── Subcomponentes compartidos por los modals ───── */

const ModalHeader = ({
  eyebrow, title, subtitle, icon, onClose,
}: { eyebrow: string; title: string; subtitle?: string; icon: string; onClose: () => void }) => (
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
          border: '1px solid var(--brand-line)',
          marginTop: 2,
        }}
      >
        <Icon name={icon} size={14} strokeWidth={1.9} />
      </span>
      <div>
        <div className="uppercase-meta">{eyebrow}</div>
        <div
          style={{
            fontSize: 16, fontWeight: 600, color: 'var(--ink)',
            letterSpacing: '-0.01em', marginTop: 1,
          }}
        >
          {title}
        </div>
        {subtitle && (
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{subtitle}</div>
        )}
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
);

const ModalFooter = ({ children }: { children: React.ReactNode }) => (
  <div
    className="flex items-center justify-end"
    style={{
      padding: '12px 22px',
      background: 'var(--surface-2)',
      borderTop: '1px solid var(--line)',
      gap: 8,
    }}
  >
    {children}
  </div>
);

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <label className="uppercase-meta" style={{ display: 'block', marginBottom: 5 }}>{label}</label>
    {children}
  </div>
);

const Input = ({
  value, onChange, placeholder, type = 'text', min, step,
}: {
  value: string; onChange: (v: string) => void;
  placeholder?: string; type?: string; min?: number; step?: number;
}) => (
  <input
    type={type}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    placeholder={placeholder}
    min={min} step={step}
    className="vc-input"
    style={type === 'number' ? { fontVariantNumeric: 'tabular-nums' } : undefined}
  />
);

const Select = ({
  value, onChange, children,
}: { value: string; onChange: (v: string) => void; children: React.ReactNode }) => (
  <select
    value={value}
    onChange={(e) => onChange(e.target.value)}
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
    {children}
  </select>
);

const Hint = ({ children }: { children: React.ReactNode }) => (
  <div style={{ fontSize: 10.5, color: 'var(--faded)', marginTop: 5 }}>{children}</div>
);

const Notice = ({ tone, children }: { tone: 'positive' | 'negative'; children: React.ReactNode }) => {
  const map = {
    positive: { bg: 'var(--positive-bg)', color: 'var(--positive)', line: 'var(--positive-line)' },
    negative: { bg: 'var(--negative-bg)', color: 'var(--negative)', line: 'var(--negative-line)' },
  };
  const m = map[tone];
  return (
    <div
      style={{
        background: m.bg, color: m.color,
        border: `1px solid ${m.line}`,
        borderRadius: 6, padding: '7px 10px',
        fontSize: 12, fontWeight: 500,
      }}
    >
      {children}
    </div>
  );
};
