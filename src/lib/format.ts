import { useEffect, useState } from 'react';

export const fmtAR = (n: number) =>
  '$' + (Number(n) || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Igual que fmtAR pero sin centavos. Para vistas de totales/tendencias (p. ej.
 *  Producción), donde los montos son grandes y los decimales son ruido. */
export const fmtAR0 = (n: number) =>
  '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');

export const fmtARsigned = (n: number) =>
  (n >= 0 ? '+' : '−') + '$' + Math.abs(Number(n) || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtPct = (n: number, dec = 1) =>
  n.toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + '%';

export const fmtInt = (n: number) =>
  Number(n || 0).toLocaleString('es-AR');

export const fmtMoneyShort = (value: number) => {
  if (value >= 1e6) return '$' + (value / 1e6).toFixed(1) + 'M';
  if (value >= 1e3) return '$' + (value / 1e3).toFixed(0) + 'k';
  return '$' + value;
};

/** Hook que anima un número desde 0 hasta target con easing cúbico. */
export const useCountUp = (target: number, opts: { duration?: number; delay?: number } = {}) => {
  const { duration = 900, delay = 0 } = opts;
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    let start: number | undefined;
    const t0 = performance.now() + delay;
    const tick = (t: number) => {
      if (t < t0) { raf = requestAnimationFrame(tick); return; }
      if (start === undefined) start = t;
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setV(target * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const fb = setTimeout(() => setV(target), delay + duration + 250);
    return () => { cancelAnimationFrame(raf); clearTimeout(fb); };
  }, [target, duration, delay]);
  return v;
};
