import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Splash screen handoff: el splash inline definido en index.html aparece al
// instante (apenas se pinta el HTML). Acá, una vez que React entró al primer
// ciclo de render, lo ocultamos con un fade suave de ~350ms. Después de la
// transición lo removemos del DOM para que no quede colgado consumiendo nodos
// ni capturando clics.
//
// Usamos requestAnimationFrame en lugar de un timeout para sincronizar con
// el primer paint de React — el cambio de splash a BootLoader queda imperceptible
// en máquinas rápidas, y en lentas el splash sigue cubriendo hasta que el
// bundle termina de levantar.
requestAnimationFrame(() => {
  const splash = document.getElementById('vc-splash');
  if (!splash) return;
  splash.classList.add('vc-splash-hide');
  setTimeout(() => splash.remove(), 450);
});
