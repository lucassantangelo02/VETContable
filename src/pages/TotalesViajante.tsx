import { useMemo } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { PrintHeader } from '../components/PrintHeader';
import { useLiveData } from '../store/liveData';
import { fmtAR } from '../lib/format';
import { printPdf } from '../lib/print';

/**
 * Devuelve un color sólido en función del porcentaje cobrado (0..100).
 * Interpola en HSL entre 5 stops para que la franja 0-50% (donde caen casi
 * todos los vets típicamente) tenga variación visible: rojo → naranja →
 * ámbar → verde-amarillento → verde. Si usáramos solo 3 stops (rojo/ámbar/
 * verde), todos los vets por debajo del 50% se veían básicamente rojos
 * iguales — que fue la primera queja del usuario. Los valores de saturación
 * y luminosidad son medianos, en línea con la paleta paper-warm de la app.
 */
function pctToColor(pct: number): string {
  const p = Math.max(0, Math.min(100, pct)) / 100;
  const stops = [
    { t: 0.00, h:   0, s: 60, l: 42 }, // rojo
    { t: 0.25, h:  18, s: 65, l: 45 }, // naranja
    { t: 0.50, h:  40, s: 70, l: 44 }, // ámbar
    { t: 0.75, h:  80, s: 55, l: 38 }, // amarillo-verde
    { t: 1.00, h: 140, s: 50, l: 34 }, // verde profundo
  ];
  // Encontrar el segmento donde cae p
  let i = 0;
  while (i < stops.length - 2 && p > stops[i + 1].t) i++;
  const a = stops[i];
  const b = stops[i + 1];
  const localT = (p - a.t) / (b.t - a.t);
  const h = a.h + (b.h - a.h) * localT;
  const s = a.s + (b.s - a.s) * localT;
  const l = a.l + (b.l - a.l) * localT;
  return `hsl(${h.toFixed(1)}, ${s.toFixed(1)}%, ${l.toFixed(1)}%)`;
}

/**
 * Totales por viajante rediseñado: tabla sobria, barra de progreso con
 * color semántico (positive ≥80 / attention ≥50 / negative <50) y total
 * general como fila muted en lugar de fila navy con texto blanco.
 */
export const TotalesViajante = () => {
  const totalesViajante = useLiveData((s) => s.totalesViajante);

  const totales = useMemo(() => {
    return totalesViajante.reduce(
      (acc, v) => ({
        deuda: acc.deuda + v.deuda,
        facturado: acc.facturado + v.facturado,
        sin_factura: acc.sin_factura + v.sin_factura,
        pagado: acc.pagado + v.pagado,
        saldoPendiente: acc.saldoPendiente + v.saldo_pendiente,
      }),
      { deuda: 0, facturado: 0, sin_factura: 0, pagado: 0, saldoPendiente: 0 }
    );
  }, [totalesViajante]);

  return (
    <div>
      <PageHeader
        eyebrow="Vista por zona"
        title="Totales por viajante"
        subtitle={`${totalesViajante.length} viajantes con deuda registrada`}
        breadcrumb="Totales"
        actions={
          <button
            onClick={() =>
              printPdf({
                title: 'Totales por viajante',
                subtitle: `${totalesViajante.length} viajante${totalesViajante.length === 1 ? '' : 's'} · deuda total ${fmtAR(totales.deuda)}`,
                orientation: 'landscape',
              })
            }
            className="vc-btn-primary"
          >
            <Icon name="file-down" size={13} /> Exportar PDF
          </button>
        }
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <PrintHeader
          title="Totales por viajante"
          subtitle={`${totalesViajante.length} viajante${totalesViajante.length === 1 ? '' : 's'}`}
        />
        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            borderRadius: 14,
            boxShadow: 'var(--shadow-card)',
            overflow: 'hidden',
          }}
        >
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full tabular" style={{ fontSize: 12.5, borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  <Th>Viajante</Th>
                  <Th align="right">Deuda total</Th>
                  <Th align="right">Facturado</Th>
                  <Th align="right">Sin factura</Th>
                  <Th align="right">Total pagado</Th>
                  <Th align="right">Saldo pendiente</Th>
                  <Th align="center">Progreso</Th>
                  <Th align="center">% Cobrado</Th>
                </tr>
              </thead>
              <tbody>
                {totalesViajante.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="text-center"
                      style={{
                        padding: '40px 18px', color: 'var(--muted)',
                        fontSize: 13, fontStyle: 'italic',
                      }}
                    >
                      Sin viajantes con deuda registrada todavía. Sincronizá Drive para ver los datos.
                    </td>
                  </tr>
                ) : totalesViajante.map((v, i) => {
                  const pct = v.deuda > 0 ? (v.pagado / v.deuda) * 100 : 0;
                  // Color continuo según %. Es SÓLIDO (no gradiente horizontal):
                  // así un vet en 20% se ve naranja-rojo, uno en 60% ámbar, uno
                  // en 90% verde — siempre visible aunque la barra sea cortita.
                  // El intento anterior usaba un gradiente de rojo→color-actual
                  // que hacía que toda barra empezara roja por la izquierda y,
                  // como la mayoría de los vets están en porcentajes bajos, se
                  // veían todas iguales (rojas).
                  const barColor = pctToColor(pct);
                  // Para el chip de % seguimos usando los tokens semánticos
                  // como fondo (mejor contraste de lectura) pero el texto del
                  // chip toma el mismo color continuo de la barra.
                  const tone =
                    pct >= 80 ? 'positive' :
                    pct >= 50 ? 'attention' :
                                'negative';
                  return (
                    <tr
                      key={v.nombre}
                      style={{
                        transition: 'background 100ms ease',
                        animation: `vc-softIn .3s ${i * 0.04}s cubic-bezier(0.16,1,0.3,1) both`,
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <Td>
                        <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{v.nombre}</span>
                      </Td>
                      <Td align="right">
                        <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{fmtAR(v.deuda)}</span>
                      </Td>
                      <Td align="right">{fmtAR(v.facturado)}</Td>
                      <Td align="right">{fmtAR(v.sin_factura)}</Td>
                      <Td align="right">
                        <span style={{ color: 'var(--positive)', fontWeight: 600 }}>{fmtAR(v.pagado)}</span>
                      </Td>
                      <Td align="right">
                        <span style={{ color: 'var(--negative)', fontWeight: 600 }}>{fmtAR(v.saldo_pendiente)}</span>
                      </Td>
                      <Td align="center">
                        <div
                          className="mx-auto"
                          style={{
                            width: 140, height: 6,
                            borderRadius: 99,
                            background: 'var(--surface-3)',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              height: '100%',
                              width: `${Math.min(100, pct)}%`,
                              background: barColor,
                              borderRadius: 99,
                              animation: 'vc-drawBar .9s cubic-bezier(0.16,1,0.3,1) both',
                              transformOrigin: 'left',
                              // Pequeña transición suave si el % cambia en vivo
                              transition: 'background 250ms ease',
                            }}
                          />
                        </div>
                      </Td>
                      <Td align="center">
                        <span
                          className="tabular"
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: 4,
                            fontSize: 11, fontWeight: 600,
                            color: barColor,
                            background: `var(--${tone}-bg)`,
                            border: `1px solid var(--${tone}-line)`,
                          }}
                        >
                          {pct.toFixed(0)}%
                        </span>
                      </Td>
                    </tr>
                  );
                })}
                {totalesViajante.length > 0 && (
                  <tr>
                    <td
                      style={{
                        padding: '14px 12px',
                        background: 'var(--surface-2)',
                        color: 'var(--ink)',
                        textTransform: 'uppercase', fontSize: 11, fontWeight: 700, letterSpacing: '0.08em',
                        borderTop: '1px solid var(--line)',
                      }}
                    >
                      Total general
                    </td>
                    {[totales.deuda, totales.facturado, totales.sin_factura, totales.pagado, totales.saldoPendiente].map((n, k) => (
                      <td
                        key={k}
                        className="tabular"
                        style={{
                          padding: '14px 12px', textAlign: 'right',
                          background: 'var(--surface-2)',
                          color: 'var(--ink)', fontWeight: 700, fontSize: 13,
                          borderTop: '1px solid var(--line)',
                        }}
                      >
                        {fmtAR(n)}
                      </td>
                    ))}
                    <td style={{ background: 'var(--surface-2)', borderTop: '1px solid var(--line)' }}></td>
                    <td
                      className="tabular"
                      style={{
                        padding: '14px 12px', textAlign: 'center',
                        background: 'var(--surface-2)',
                        color: 'var(--ink)', fontWeight: 700,
                        borderTop: '1px solid var(--line)',
                      }}
                    >
                      {totales.deuda > 0 ? ((totales.pagado / totales.deuda) * 100).toFixed(0) : 0}%
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

const Th = ({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'right' | 'center' }) => (
  <th
    style={{
      textAlign: align,
      background: 'var(--surface-2)',
      color: 'var(--muted)',
      fontSize: 10.5, fontWeight: 600,
      textTransform: 'uppercase', letterSpacing: '0.08em',
      padding: '10px 12px',
      borderBottom: '1px solid var(--line)',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </th>
);

const Td = ({ children, align = 'left' }: { children: React.ReactNode; align?: 'left' | 'right' | 'center' }) => (
  <td
    style={{
      textAlign: align,
      padding: '11px 12px',
      color: 'var(--ink-2)',
      borderBottom: '1px solid var(--line-2)',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </td>
);
