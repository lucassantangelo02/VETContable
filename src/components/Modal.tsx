import { ReactNode, useEffect } from 'react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  width?: number;
  children: ReactNode;
  contentClass?: string;
}

/**
 * Modal rediseñado: overlay con backdrop blur sutil, panel con borde
 * crema y radio 14px (no 24px). Sin sombras excesivas.
 * Misma interfaz de props que la versión anterior.
 */
export const Modal = ({ open, onClose, width = 720, children, contentClass = '' }: ModalProps) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center modal-overlay"
      role="dialog"
      aria-modal="true"
      style={{
        background: 'rgba(20, 25, 40, 0.42)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        padding: 24,
        animation: 'vc-fadeOnly .14s ease-out both',
      }}
      onClick={onClose}
    >
      <div
        className={`relative overflow-hidden flex flex-col ${contentClass}`}
        style={{
          width,
          maxWidth: '92vw',
          maxHeight: '92vh',
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          borderRadius: 14,
          boxShadow: '0 32px 64px -16px rgba(15, 26, 43, 0.32)',
          animation: 'vc-modalIn .18s cubic-bezier(0.32,0.72,0,1) both',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
};
