import { describe, it, expect } from 'vitest';
import {
  limpiarMonto,
  parsearFechaArg,
  calcularTramoAging,
  normalizarNombre,
  clasificarComprobanteResumen,
  acumularFacturadoEnRango,
  acumularFacturadoPorMes,
} from './normalizar';

/* ════════════════════════════════════════════════════════════════
   limpiarMonto — interpretación de montos en formato argentino / mixto.
   ════════════════════════════════════════════════════════════════ */
describe('limpiarMonto', () => {
  it('entero crudo sin separadores', () => {
    expect(limpiarMonto('111300')).toBe(111300);
    expect(limpiarMonto('0')).toBe(0);
  });

  it('decimal con punto (formato de los exports contables)', () => {
    expect(limpiarMonto('25852.39')).toBeCloseTo(25852.39, 5);
    expect(limpiarMonto('-0.005')).toBeCloseTo(-0.005, 5);
  });

  it('decimal argentino con coma', () => {
    expect(limpiarMonto('1234,56')).toBeCloseTo(1234.56, 5);
    expect(limpiarMonto('1,5')).toBeCloseTo(1.5, 5);
  });

  it('miles AR + decimal: 1.234,56 → 1234.56', () => {
    expect(limpiarMonto('1.234,56')).toBeCloseTo(1234.56, 5);
    expect(limpiarMonto('$ 1.234,56')).toBeCloseTo(1234.56, 5);
  });

  it('miles US + decimal: 1,234.56 → 1234.56', () => {
    expect(limpiarMonto('1,234.56')).toBeCloseTo(1234.56, 5);
  });

  it('coma de miles sin decimales: 1,234 → 1234', () => {
    expect(limpiarMonto('1,234')).toBe(1234);
  });

  // Regresión del fix: antes "1.234.567" se leía como 1.234 (parseFloat cortaba
  // en el segundo punto). Con 2+ puntos y sin coma, son separadores de miles.
  it('miles AR solo con puntos (2+ puntos): 1.234.567 → 1234567', () => {
    expect(limpiarMonto('1.234.567')).toBe(1234567);
    expect(limpiarMonto('12.345.678')).toBe(12345678);
  });

  it('miles AR con puntos + decimal con coma: 1.234.567,89', () => {
    expect(limpiarMonto('1.234.567,89')).toBeCloseTo(1234567.89, 4);
  });

  // El caso ambiguo de UN solo punto se respeta como decimal a propósito
  // (proteger los centavos como -0.005 pesa más que adivinar miles).
  it('un solo punto se deja como decimal (caso ambiguo documentado)', () => {
    expect(limpiarMonto('1.234')).toBeCloseTo(1.234, 5);
  });

  it('vacío / nulo / number passthrough', () => {
    expect(limpiarMonto('')).toBe(0);
    expect(limpiarMonto(null)).toBe(0);
    expect(limpiarMonto(undefined)).toBe(0);
    expect(limpiarMonto(1234.5)).toBe(1234.5);
  });
});

/* ════════════════════════════════════════════════════════════════
   parsearFechaArg
   ════════════════════════════════════════════════════════════════ */
describe('parsearFechaArg', () => {
  it('DD/MM/YYYY', () => {
    const d = parsearFechaArg('18/02/2026')!;
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 1, 18]);
  });
  it('año de 2 dígitos → 20XX', () => {
    expect(parsearFechaArg('05/03/25')!.getFullYear()).toBe(2025);
  });
  it('ISO YYYY-MM-DD', () => {
    const d = parsearFechaArg('2026-03-17')!;
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 2, 17]);
  });
  it('inválida → null', () => {
    expect(parsearFechaArg('')).toBeNull();
    expect(parsearFechaArg('33/13/2026')).toBeNull();
  });
});

/* ════════════════════════════════════════════════════════════════
   calcularTramoAging — fija los cortes verificados contra datos reales
   (hoy = 10/06/2026). El límite de 3 meses cae alrededor del 10/03.
   ════════════════════════════════════════════════════════════════ */
describe('calcularTramoAging (hoy = 2026-06-10)', () => {
  const hoy = new Date(2026, 5, 10);

  it('al día (<3m): movimientos del 12-19/03/2026 → 0', () => {
    expect(calcularTramoAging('17/03/2026', hoy)).toBe(0);
    expect(calcularTramoAging('12/03/2026', hoy)).toBe(0);
    expect(calcularTramoAging('16/03/2026', hoy)).toBe(0);
  });

  it('>3m: principios de marzo y febrero → 1', () => {
    expect(calcularTramoAging('02/03/2026', hoy)).toBe(1); // 3m 8d
    expect(calcularTramoAging('10/03/2026', hoy)).toBe(1); // exactamente 3m → "más de 3m"
    expect(calcularTramoAging('18/02/2026', hoy)).toBe(1);
    expect(calcularTramoAging('19/12/2025', hoy)).toBe(1);
  });

  it('>6m: nov/dic 2025 → 2', () => {
    expect(calcularTramoAging('01/12/2025', hoy)).toBe(2);
    expect(calcularTramoAging('19/11/2025', hoy)).toBe(2);
  });

  it('>9m: 2024 → 3', () => {
    expect(calcularTramoAging('11/10/2024', hoy)).toBe(3);
  });

  it('fecha inválida → 3 (bucket más viejo, por seguridad)', () => {
    expect(calcularTramoAging('', hoy)).toBe(3);
    expect(calcularTramoAging('no-es-fecha', hoy)).toBe(3);
  });
});

/* ════════════════════════════════════════════════════════════════
   normalizarNombre
   ════════════════════════════════════════════════════════════════ */
describe('normalizarNombre', () => {
  it('mayúsculas + sin acentos + palabras ordenadas', () => {
    expect(normalizarNombre('Bellocq, Josefina')).toBe('BELLOCQ JOSEFINA');
    expect(normalizarNombre('JOSEFINA BELLOCQ')).toBe('BELLOCQ JOSEFINA');
    expect(normalizarNombre('José  Pérez')).toBe('JOSE PEREZ');
  });
  it('vacío → vacío', () => {
    expect(normalizarNombre('')).toBe('');
  });
});

/* ════════════════════════════════════════════════════════════════
   clasificarComprobanteResumen — fuente única de detección de comprobantes.
   Filas con layout real: [1]=FECHA, [2]=COMPROBANTE, [8]=DEBE, [9]=HABER, [11]=SALDO.
   ════════════════════════════════════════════════════════════════ */
describe('clasificarComprobanteResumen', () => {
  const fila = (parts: Record<number, unknown>): unknown[] => {
    const row = new Array(12).fill('');
    for (const k of Object.keys(parts)) row[Number(k)] = parts[Number(k)];
    return row;
  };

  it('DI (débito) → monto del DEBE (col 8)', () => {
    const c = clasificarComprobanteResumen(
      fila({ 1: '18/02/2026', 2: 'DI-00001-00034846', 8: '111300', 11: '111300' })
    )!;
    expect(c.tipo).toBe('DI');
    expect(c.fecha).toBe('18/02/2026');
    expect(c.monto).toBe(111300);
  });

  it('FC → débito; FC con monto negativo chico se respeta', () => {
    const c = clasificarComprobanteResumen(fila({ 1: '11/10/2024', 2: 'FC-A-00004-00008604', 8: '-0.005' }))!;
    expect(c.tipo).toBe('FC');
    expect(c.monto).toBeCloseTo(-0.005, 5);
  });

  it('NC (crédito) → monto del HABER (col 9)', () => {
    const c = clasificarComprobanteResumen(fila({ 1: '01/01/2026', 2: 'NC-00001-0001', 9: '5000' }))!;
    expect(c.tipo).toBe('NC');
    expect(c.monto).toBe(5000);
  });

  it('REC y CI (pagos) → crédito desde HABER', () => {
    expect(clasificarComprobanteResumen(fila({ 1: '05/03/2026', 2: 'REC-1', 9: '10000' }))!.tipo).toBe('REC');
    expect(clasificarComprobanteResumen(fila({ 1: '05/03/2026', 2: 'CI-1', 9: '8000' }))!.tipo).toBe('CI');
  });

  it('SALDO ANTERIOR → tipo dedicado, monto desde SALDO (col 11)', () => {
    const c = clasificarComprobanteResumen(
      fila({ 1: '29/02/2000', 2: 'SALDO ANTERIOR', 4: 'SALDO ANTERIOR al 2000-02-29', 11: '7500' })
    )!;
    expect(c.tipo).toBe('SALDO_ANTERIOR');
    expect(c.monto).toBe(7500);
  });

  it('encabezado / fila de cuenta / vacío → null', () => {
    expect(clasificarComprobanteResumen(fila({ 1: 'FECHA ', 2: 'COMPROBANTE', 8: 'DEBE', 9: 'HABER' }))).toBeNull();
    expect(clasificarComprobanteResumen(fila({ 1: 'Cuenta:  AMETZA | PES' }))).toBeNull();
    expect(clasificarComprobanteResumen([])).toBeNull();
  });
});

/* ════════════════════════════════════════════════════════════════
   acumularFacturadoEnRango — núcleo del "facturado del período".
   Es lo que decide qué entra en cada mes; estos tests fijan el filtro
   mes a mes con datos sintéticos (marzo vs mayo), que es justo lo que
   hay que poder verificar sin depender de los archivos reales de Drive.

   Layout de fila: [1]=FECHA, [2]=COMPROBANTE, [8]=DEBE, [9]=HABER.
   ════════════════════════════════════════════════════════════════ */
describe('acumularFacturadoEnRango', () => {
  // Construye una fila de resumen de 12 columnas con los campos dados.
  const fila = (parts: Record<number, unknown>): unknown[] => {
    const row = new Array(12).fill('');
    for (const k of Object.keys(parts)) row[Number(k)] = parts[Number(k)];
    return row;
  };
  const cliente = (nombre: string) => fila({ 1: `CLIENTE: ${nombre}` });
  const debe = (fecha: string, comp: string, monto: number) => fila({ 1: fecha, 2: comp, 8: String(monto) });
  const haber = (fecha: string, comp: string, monto: number) => fila({ 1: fecha, 2: comp, 9: String(monto) });

  // Mismo armado de rango que procesarFacturadoPeriodo: 'hasta' incluye el día entero.
  const rango = (desde: string, hasta: string): [number, number] => [
    parsearFechaArg(desde)!.getTime(),
    parsearFechaArg(hasta)!.getTime() + (24 * 60 * 60 * 1000 - 1),
  ];

  const k = (nombre: string) => normalizarNombre(nombre);

  // Dataset con movimientos de marzo y mayo para dos clientes.
  const archivo: unknown[][] = [
    cliente('BELLOCQ JOSEFINA'),
    debe('15/03/2026', 'FC-A-00001', 100000), // marzo
    debe('20/05/2026', 'DI-00002', 50000),    // mayo
    haber('25/05/2026', 'NC-00003', 10000),   // mayo — la NC resta
    haber('18/05/2026', 'REC-00004', 99999),  // mayo — pago, NO factura
    cliente('PEREZ JUAN'),
    debe('05/03/2026', 'FC-A-00005', 7000),   // marzo
    debe('10/05/2026', 'FC-A-00006', 30000),  // mayo
  ];

  it('separa marzo de mayo: cada mes suma sólo sus comprobantes', () => {
    const [d1, h1] = rango('2026-03-01', '2026-03-31');
    const marzo = acumularFacturadoEnRango([archivo], d1, h1);
    expect(marzo.size).toBe(2);
    expect(marzo.get(k('BELLOCQ JOSEFINA'))!.monto).toBe(100000);
    expect(marzo.get(k('PEREZ JUAN'))!.monto).toBe(7000);

    const [d2, h2] = rango('2026-05-01', '2026-05-31');
    const mayo = acumularFacturadoEnRango([archivo], d2, h2);
    expect(mayo.size).toBe(2);
    // BELLOCQ: DI 50000 − NC 10000 = 40000 (el REC no entra).
    expect(mayo.get(k('BELLOCQ JOSEFINA'))!.monto).toBe(40000);
    expect(mayo.get(k('PEREZ JUAN'))!.monto).toBe(30000);
  });

  it('los pagos (REC/CI) y el saldo anterior no cuentan como facturación', () => {
    const archivoPagos: unknown[][] = [
      cliente('SOLO PAGOS'),
      fila({ 1: '10/05/2026', 2: 'SALDO ANTERIOR', 4: 'SALDO ANTERIOR al 2026-04-30', 11: '500000' }),
      haber('11/05/2026', 'REC-1', 80000),
      haber('12/05/2026', 'CI-1', 20000),
    ];
    const [d, h] = rango('2026-05-01', '2026-05-31');
    const res = acumularFacturadoEnRango([archivoPagos], d, h);
    expect(res.size).toBe(0); // nada de esto es facturación
  });

  it('suma el mismo cliente entre varios archivos', () => {
    const archA: unknown[][] = [cliente('BELLOCQ JOSEFINA'), debe('10/05/2026', 'FC-1', 50000)];
    const archB: unknown[][] = [cliente('Bellocq, Josefina'), debe('20/05/2026', 'FC-2', 25000)];
    const [d, h] = rango('2026-05-01', '2026-05-31');
    const res = acumularFacturadoEnRango([archA, archB], d, h);
    // Mismo cliente (normaliza igual aunque venga con coma/orden distinto).
    expect(res.size).toBe(1);
    expect(res.get(k('BELLOCQ JOSEFINA'))!.monto).toBe(75000);
  });

  it('respeta los límites del rango: incluye el día "hasta", excluye el siguiente', () => {
    const arch: unknown[][] = [
      cliente('LIMITE'),
      debe('31/05/2026', 'FC-1', 1000), // último día de mayo → entra
      debe('01/06/2026', 'FC-2', 9999), // primer día de junio → afuera
    ];
    const [d, h] = rango('2026-05-01', '2026-05-31');
    const res = acumularFacturadoEnRango([arch], d, h);
    expect(res.get(k('LIMITE'))!.monto).toBe(1000);
  });

  it('ignora movimientos que aparecen antes de cualquier fila de cliente', () => {
    const arch: unknown[][] = [
      debe('10/05/2026', 'FC-1', 12345), // sin CLIENTE: previo → se descarta
      cliente('RECIEN AHORA'),
      debe('11/05/2026', 'FC-2', 500),
    ];
    const [d, h] = rango('2026-05-01', '2026-05-31');
    const res = acumularFacturadoEnRango([arch], d, h);
    expect(res.size).toBe(1);
    expect(res.get(k('RECIEN AHORA'))!.monto).toBe(500);
  });

  // Distribución por mes: un mismo rango amplio se reparte por mes de la fecha.
  // Reusa el mismo dataset (marzo + mayo) y comprueba la suma de cada mes.
  it('por mes: reparte el rango por el mes de cada comprobante', () => {
    const [d, h] = rango('2026-01-01', '2026-12-31');
    const m = acumularFacturadoPorMes([archivo], d, h);
    expect(m.size).toBe(2);
    expect(m.get(202603)).toBe(107000); // marzo: BELLOCQ 100000 + PEREZ 7000
    expect(m.get(202605)).toBe(70000);  // mayo: 50000 − 10000 (NC) + 30000 (REC no cuenta)
  });

  it('por mes: respeta el rango (sólo los meses dentro del filtro)', () => {
    const [d, h] = rango('2026-05-01', '2026-05-31');
    const m = acumularFacturadoPorMes([archivo], d, h);
    expect(m.size).toBe(1);
    expect(m.get(202605)).toBe(70000);
    expect(m.has(202603)).toBe(false);
  });
});
