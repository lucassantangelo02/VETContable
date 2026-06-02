import { useConfig } from '../store/config';

interface PrintHeaderProps {
  title: string;
  subtitle?: string;
}

/**
 * Header que aparece SOLO al exportar a PDF (oculto en pantalla normal).
 * Se monta dentro de cada página que tiene "Exportar PDF".
 * El CSS @media print activa esto cuando html tiene la clase .vc-print-mode.
 *
 * Rediseño: monograma navy en lugar del logo + Inter en todo (sin Newsreader).
 */
export const PrintHeader = ({ title, subtitle }: PrintHeaderProps) => {
  const labName = useConfig((s) => s.labName);

  return (
    <div className="vc-print-header">
      <div
        style={{
          width: 44, height: 44, borderRadius: 8,
          background: '#15324F', color: '#F5F2EB',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em',
        }}
      >
        D
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: '8.5pt', textTransform: 'uppercase', letterSpacing: '0.1em', color: '#525866', fontWeight: 600 }}>
          {labName} · Sistema Cobranzas
        </div>
        <div style={{ fontSize: '17pt', fontWeight: 600, color: '#15324F', marginTop: 2, letterSpacing: '-0.01em' }}>
          {title}
        </div>
        {subtitle && (
          <div style={{ fontSize: '9pt', color: '#525866', marginTop: 2 }}>
            {subtitle}
          </div>
        )}
      </div>
      <div style={{ textAlign: 'right', fontSize: '9pt', color: '#525866' }}>
        <div style={{ fontSize: '7.5pt', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>
          Generado el
        </div>
        <div className="tabular" style={{ fontWeight: 600, color: '#161A22' }}>
          {new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
        </div>
        <div className="tabular" style={{ fontSize: '8pt' }}>
          {new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
    </div>
  );
};
