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
  } else if (str.includes('.') && !str.includes(',')) {
    // Sólo puntos. Dos o más puntos = separadores de miles (formato argentino
    // "1.234.567") → se quitan todos. Un único punto se respeta como separador
    // decimal: en los exports contables los montos vienen con el punto como
    // decimal ("25852.39", "-0.005"), así que tratarlo como miles rompería los
    // centavos. El caso ambiguo de un solo punto con 3 dígitos ("1.234") se
    // deja como decimal a propósito, por seguridad sobre los montos chicos.
    const puntos = (str.match(/\./g) || []).length;
    if (puntos >= 2) str = str.replace(/\./g, '');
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

/* ───── Clasificación de filas del resumen de cuenta ───── */

/** Tipo de movimiento detectado en una fila de un resumen de cuenta. */
export type TipoComprobante = 'FC' | 'DI' | 'ND' | 'NC' | 'REC' | 'CI' | 'SALDO_ANTERIOR';

export interface ComprobanteResumen {
  tipo: TipoComprobante;
  /** Texto crudo de la fecha (columna 1). */
  fecha: string;
  /** Monto ya resuelto: DEBE para FC/DI/ND, HABER para NC/REC/CI, SALDO para saldo anterior. */
  monto: number;
  /** Texto crudo de la celda de monto usada (para el sentinela / log de montos ilegibles). */
  celdaMonto: string;
}

/**
 * Clasifica una fila de un resumen de cuenta y extrae su monto.
 *
 * Es la ÚNICA fuente de verdad de cómo se detectan los comprobantes y de qué
 * columna sale cada monto. Tanto el parser de aging (sync) como el cálculo de
 * "facturado del período" la usan, para no tener dos copias de la misma lógica
 * que se desincronicen.
 *
 * Layout de columnas (0-indexado): [1]=FECHA, [2]=COMPROBANTE, [7..8]=DEBE,
 * [9]=HABER, [11]=SALDO. La detección del tipo mira columnas 1 y 2 (a veces el
 * prefijo cae en una, a veces en la otra). Devuelve `null` si la fila no es un
 * movimiento reconocible (encabezados, separadores, fila de cliente, etc.).
 */
export const clasificarComprobanteResumen = (col: unknown[]): ComprobanteResumen | null => {
  if (!col || col.length === 0) return null;
  const txtCol1 = (col[1] ?? '').toString().toUpperCase();
  const txtCol2 = (col[2] ?? '').toString().toUpperCase();
  const fecha = (col[1] ?? '').toString().trim();

  // Saldo anterior: arrastre del período previo (monto en la columna SALDO).
  if (txtCol2.includes('SALDO ANTERIOR') || txtCol1.includes('SALDO ANTERIOR')) {
    return {
      tipo: 'SALDO_ANTERIOR',
      fecha,
      monto: limpiarMonto(col[11]),
      celdaMonto: (col[11] ?? '').toString().trim(),
    };
  }

  // Mismo patrón que el Apps Script original: prefijo + espacio o guión.
  const es = (re: RegExp) => re.test(txtCol1) || re.test(txtCol2);
  let tipo: TipoComprobante | null = null;
  if (es(/^FC[\s\-]/)) tipo = 'FC';
  else if (es(/^DI[\s\-]/)) tipo = 'DI';
  else if (es(/^ND[\s\-]/)) tipo = 'ND';
  else if (es(/^NC[\s\-]/)) tipo = 'NC';
  else if (es(/^REC[\s\-]/)) tipo = 'REC';
  else if (es(/^CI[\s\-]/)) tipo = 'CI';
  if (!tipo) return null;

  if (tipo === 'FC' || tipo === 'DI' || tipo === 'ND') {
    // Débito: monto en DEBE (col 8), con fallback a col 7.
    let monto = limpiarMonto(col[8]);
    if (monto === 0) monto = limpiarMonto(col[7]);
    return { tipo, fecha, monto, celdaMonto: ((col[8] || col[7]) ?? '').toString().trim() };
  }
  // Crédito / pago (NC/REC/CI): monto en HABER (col 9), con fallback a col 8.
  let monto = limpiarMonto(col[9]);
  if (monto === 0) monto = limpiarMonto(col[8]);
  return { tipo, fecha, monto, celdaMonto: ((col[9] || col[8]) ?? '').toString().trim() };
};

/* ───── Facturado por período (núcleo puro) ───── */

/** Facturado acumulado de un cliente dentro de un rango de fechas. */
export interface FacturadoAcumulado {
  /** Nombre crudo del cliente, tal como aparece en el resumen (sin normalizar). */
  nombre: string;
  /** Suma de los comprobantes de facturación en el rango (NC restan). */
  monto: number;
}

/**
 * Núcleo puro del cálculo de "facturado del período".
 *
 * Dado el contenido ya parseado de varios resúmenes de cuenta y un rango de
 * fechas [tDesde, tHasta] (epoch ms, inclusivo en ambos extremos), recorre las
 * filas sumando sólo los comprobantes de FACTURACIÓN cuya fecha real cae en el
 * rango: FC/DI/ND suman, NC resta. Los pagos (REC/CI) y el saldo anterior NO
 * cuentan. Agrupa por nombre de cliente normalizado.
 *
 * Cada `archivo` es la matriz de filas de un resumen; dentro de cada uno, las
 * filas "CLIENTE: <nombre>" cambian el cliente al que se le imputan los
 * movimientos siguientes (igual que en el export contable original).
 *
 * Es la parte testeable de `procesarFacturadoPeriodo` (sin IO de Drive ni DB):
 * permite verificar el filtro mes a mes con datos sintéticos.
 */
export const acumularFacturadoEnRango = (
  archivos: unknown[][][],
  tDesde: number,
  tHasta: number,
): Map<string, FacturadoAcumulado> => {
  const porVetNorm = new Map<string, FacturadoAcumulado>();

  for (const filas of archivos) {
    if (!filas) continue;
    let veteActual = '';
    for (const col of filas) {
      if (!col || col.length === 0) continue;

      // Fila de cliente: cambia a quién se le imputan los movimientos de abajo.
      const rowStr = col.map((c) => (c ?? '').toString()).join(';').toUpperCase();
      if (rowStr.includes('CLIENTE:') && !rowStr.includes('TOTAL GENERAL')) {
        const raw = (col[3] || col[2] || col[1] || '').toString().toUpperCase();
        veteActual = raw.replace('CLIENTE:', '').replace(/;/g, '').trim();
        continue;
      }

      // Sólo comprobantes de facturación (REC/CI/SALDO ANTERIOR quedan afuera).
      const comp = clasificarComprobanteResumen(col);
      if (!comp || (comp.tipo !== 'FC' && comp.tipo !== 'DI' && comp.tipo !== 'ND' && comp.tipo !== 'NC')) continue;

      const fecha = parsearFechaArg(comp.fecha);
      if (!fecha) continue;
      const t = fecha.getTime();
      if (t < tDesde || t > tHasta) continue;
      if (!veteActual) continue;

      const monto = comp.tipo === 'NC' ? -comp.monto : comp.monto; // las NC restan
      if (monto === 0) continue;

      const nv = normalizarNombre(veteActual);
      const cur = porVetNorm.get(nv) || { nombre: veteActual, monto: 0 };
      cur.monto += monto;
      porVetNorm.set(nv, cur);
    }
  }

  return porVetNorm;
};

/**
 * Como `acumularFacturadoEnRango` pero agrupa por MES de la fecha del
 * comprobante (clave numérica `año*100 + mes`) en vez de por cliente. Sirve
 * para ver la distribución mensual de un rango: filtrar 01/03–30/04 y ver
 * cuánto cae en marzo y cuánto en abril (los resúmenes de cuenta traen
 * movimientos de varios meses, no sólo del mes en curso).
 *
 * Misma clasificación y mismos filtros que `acumularFacturadoEnRango`, así el
 * gran total por mes coincide con el total por cliente del mismo rango.
 */
export const acumularFacturadoPorMes = (
  archivos: unknown[][][],
  tDesde: number,
  tHasta: number,
): Map<number, number> => {
  const porMes = new Map<number, number>();

  for (const filas of archivos) {
    if (!filas) continue;
    let veteActual = '';
    for (const col of filas) {
      if (!col || col.length === 0) continue;

      const rowStr = col.map((c) => (c ?? '').toString()).join(';').toUpperCase();
      if (rowStr.includes('CLIENTE:') && !rowStr.includes('TOTAL GENERAL')) {
        const raw = (col[3] || col[2] || col[1] || '').toString().toUpperCase();
        veteActual = raw.replace('CLIENTE:', '').replace(/;/g, '').trim();
        continue;
      }

      const comp = clasificarComprobanteResumen(col);
      if (!comp || (comp.tipo !== 'FC' && comp.tipo !== 'DI' && comp.tipo !== 'ND' && comp.tipo !== 'NC')) continue;

      const fecha = parsearFechaArg(comp.fecha);
      if (!fecha) continue;
      const t = fecha.getTime();
      if (t < tDesde || t > tHasta) continue;
      if (!veteActual) continue;

      const monto = comp.tipo === 'NC' ? -comp.monto : comp.monto;
      if (monto === 0) continue;

      const mk = fecha.getFullYear() * 100 + (fecha.getMonth() + 1);
      porMes.set(mk, (porMes.get(mk) || 0) + monto);
    }
  }

  return porMes;
};
