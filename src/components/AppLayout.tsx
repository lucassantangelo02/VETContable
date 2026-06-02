import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { ActualizacionBanner } from './ActualizacionBanner';
import { ConfigModal } from '../modals/Configuracion';
import { HistorialModal } from '../modals/Historial';
import { useConfig } from '../store/config';

export const AppLayout = () => {
  const theme = useConfig((s) => s.theme);
  const [configOpen, setConfigOpen] = useState(false);
  const [historialOpen, setHistorialOpen] = useState(false);

  // Sincroniza la clase 'dark' en <html> con el store
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  return (
    <div className="min-h-screen flex" style={{ background: 'var(--bg)' }}>
      <Sidebar
        onOpenConfig={() => setConfigOpen(true)}
        onOpenHistorial={() => setHistorialOpen(true)}
      />
      <main className="flex-1 min-w-0">
        <Outlet />
      </main>
      <ConfigModal open={configOpen} onClose={() => setConfigOpen(false)} />
      <HistorialModal open={historialOpen} onClose={() => setHistorialOpen(false)} />
      <ActualizacionBanner />
    </div>
  );
};
