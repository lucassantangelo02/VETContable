import { ReactNode } from 'react';

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: string;
  eyebrow?: string;
  actions?: ReactNode;
  /**
   * @deprecated El breadcrumb "VetCobranzas › X" se retiró por pedido del cliente.
   * La prop se mantiene en la interfaz para no romper los callers existentes,
   * pero ya no se renderiza.
   */
  breadcrumb?: string;
}

/**
 * PageHeader rediseñado: sticky top bar con eyebrow + título + subtítulo
 * en una línea horizontal, acciones a la derecha. Sin tipografía serif gigante.
 * Manteniene la misma interfaz de props que la versión anterior.
 */
export const PageHeader = ({ title, subtitle, eyebrow, actions }: PageHeaderProps) => (
  <header
    className="flex items-center justify-between page-header"
    style={{
      padding: '18px 32px',
      borderBottom: '1px solid var(--line)',
      background: 'var(--bg)',
      position: 'sticky',
      top: 0,
      zIndex: 5,
    }}
  >
    <div className="flex items-baseline min-w-0" style={{ gap: 12 }}>
      <h1
        style={{
          margin: 0,
          fontSize: 20,
          fontWeight: 600,
          color: 'var(--ink)',
          letterSpacing: '-0.01em',
          whiteSpace: 'nowrap',
        }}
      >
        {title}
      </h1>
      {eyebrow && (
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: 'var(--muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            whiteSpace: 'nowrap',
          }}
        >
          {eyebrow}
        </span>
      )}
      {subtitle && (
        <span
          className="truncate"
          style={{
            fontSize: 12.5,
            color: 'var(--muted)',
          }}
        >
          {subtitle}
        </span>
      )}
    </div>
    {actions && <div className="flex items-center shrink-0" style={{ gap: 8 }}>{actions}</div>}
  </header>
);
