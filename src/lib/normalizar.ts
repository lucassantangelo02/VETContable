/**
 * Normaliza un nombre para matching. Mismo algoritmo que el Apps Script original:
 *   1. UPPERCASE
 *   2. Quitar acentos (NFD + remover marks combining)
 *   3. Reemplazar puntuación común por espacios
 *   4. Colapsar espacios múltiples
 *   5. Splittear por espacio, sortear las palabras alfabéticamente, y joinear
 *
 * Esto matchea "BELLOCQ JOSEFINA" con "JOSEFINA BELLOCQ" y con "Bellocq, Josefina".
 */
export const normalizarNombre = (n: string): string => {
  if (!n) return '';
  return n
    .toString()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[,.\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .sort()
    .join(' ');
};

/**
 * Limpia un monto que puede venir como string con formato argentino.
 * Soporta: "$ 1.234,56", "1234.56", "1,234.56", "1.234", "1234".
 * Mismo algoritmo que el Apps Script.
 */
export const limpiarMonto = (val: unknown): number => {
  if (val === '' || val === null || val === undefined) return 0;
  if (typeof val === 'number') return val;
  let str = String(val).replace(/\$/g, '').replace(/'/g, '').trim();
  if (!str) return 0;

  const tieneComaYPunto = str.includes(',') && str.includes('.');
  if (tieneComaYPunto) {
    const ultComa = str.lastIndexOf(',');
    const ultPunto = str.lastIndexOf('.');
    if (ultPunto > ultComa) str = str.replace(/,/g, '');
    else str = str.replace(/\./g, '').replace(',', '.');
  } else if (str.includes(',') && !str.includes('.')) {
    const partes = str.split(',');
    if (partes[partes.length - 1].length === 3) {
      str = str.replace(/,/g, '');
    } else {
      str = str.replace(',', '.');
    }
  }
  return parseFloat(str) || 0;
};

/**
 * Parsea una fecha en formato argentino (DD/MM/YYYY) o ISO (YYYY-MM-DD).
 * Tolerante a separadores `/` o `-`, y años de 2 dígitos (se asume 20XX).
 * Devuelve null si no es válida.
 */
export const parsearFechaArg = (fechaStr: string): Date | null => {
  if (!fechaStr) return null;
  const s = fechaStr.toString().trim();
  if (!s) return null;

  // Intentar formato argentino: DD/MM/YYYY o DD-MM-YYYY
  let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (m) {
    const dia = parseInt(m[1], 10);
    const mes = parseInt(m[2], 10);
    let anio = parseInt(m[3], 10);
    if (anio < 100) anio += 2000; // "25" → 2025
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
    const d = new Date(anio, mes - 1, dia);
    if (isNaN(d.getTime())) return null;
    return d;
  }

  // Intentar formato ISO: YYYY-MM-DD
  m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (m) {
    const anio = parseInt(m[1], 10);
    const mes = parseInt(m[2], 10);
    const dia = parseInt(m[3], 10);
    const d = new Date(anio, mes - 1, dia);
    if (isNaN(d.getTime())) return null;
    return d;
  }

  // Último intento: parse nativo de JS (formatos tipo "2026-03-15T...")
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d;
  return null;
};

/**
 * Calcula el tramo de aging de una fecha respecto al día de hoy.
 *
 * Devuelve:
 *   0 → al día (< 3 meses)
 *   1 → > 3 meses
 *   2 → > 6 meses
 *   3 → > 9 meses (o fecha inválida, por seguridad)
 *
 * Mismo algoritmo que el Apps Script original.
 */
export const calcularTramoAging = (fechaStr: string, hoy: Date): 0 | 1 | 2 | 3 => {
  const fecha = parsearFechaArg(fechaStr);
  if (!fecha) return 3;

  let meses = (hoy.getFullYear() - fecha.getFullYear()) * 12 +
              (hoy.getMonth() - fecha.getMonth());
  if (hoy.getDate() < fecha.getDate()) meses--;

  if (meses < 3) return 0;
  if (meses < 6) return 1;
  if (meses < 9) return 2;
  return 3;
};
