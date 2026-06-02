/**
 * Helper para "exportar a PDF" usando el diálogo de impresión nativo del WebView.
 *
 * Cómo funciona:
 *   1. Cuando el usuario apreta "Exportar PDF", la página entra en modo "print":
 *      - Se agrega la clase `vc-print-mode` al <html> y un atributo data-print-title.
 *      - Esa clase activa el CSS `@media print` (definido en index.css):
 *        oculta sidebar/headers de la app, agrega header propio con logo+lab+fecha,
 *        escala tablas, y maneja quiebres de página.
 *   2. Se llama window.print() — Edge WebView en Tauri abre el diálogo
 *      "Guardar como PDF" de Windows (también permite imprimir en papel real).
 *   3. Cuando el usuario guarda o cancela, se quita la clase y vuelve a la vista normal.
 *
 * No usa `pdf-lib` ni ninguna dependencia extra: 0 KB de bundle adicional.
 */

export interface PrintOptions {
  /** Título que aparece arriba del PDF (ej: "Resumen general", "Dashboard ejecutivo"). */
  title: string;
  /** Subtítulo opcional debajo del título. */
  subtitle?: string;
  /** Orientación del PDF — algunas tablas anchas necesitan landscape. */
  orientation?: 'portrait' | 'landscape';
  /**
   * Escala de impresión (1 = 100%). Para tablas muy anchas (ej. Resumen con la
   * columna ">9 meses") un valor menor a 1 achica todo el contenido para que
   * entre en el ancho de la hoja y no se corte. Se aplica con `zoom` dentro de
   * `@media print`, que el WebView de Edge (Chromium) respeta.
   */
  scale?: number;
}

let cleanupTimer: number | null = null;

export function printPdf(options: PrintOptions): void {
  const { orientation = 'portrait', scale = 1 } = options;

  // Inserto un style con @page que define la orientación, y opcionalmente el
  // zoom de impresión cuando se pide una escala distinta de 100%.
  const styleEl = document.createElement('style');
  styleEl.id = 'vc-print-page-style';
  const zoomRule = scale !== 1
    ? ` @media print { html.vc-print-mode body { zoom: ${scale}; } }`
    : '';
  styleEl.textContent =
    `@page { size: A4 ${orientation}; margin: 1.5cm 1.2cm 1.8cm 1.2cm; }${zoomRule}`;
  document.head.appendChild(styleEl);

  document.documentElement.classList.add('vc-print-mode');

  // Esperá a que se aplique el layout antes de imprimir
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.print();
      if (cleanupTimer !== null) clearTimeout(cleanupTimer);
      cleanupTimer = window.setTimeout(cleanup, 1500);
      window.addEventListener('afterprint', cleanup, { once: true });
    });
  });
}

function cleanup() {
  if (cleanupTimer !== null) {
    clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }
  document.documentElement.classList.remove('vc-print-mode');
  const styleEl = document.getElementById('vc-print-page-style');
  if (styleEl) styleEl.remove();
}
