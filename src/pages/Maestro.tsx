import { useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { fmtAR } from '../lib/format';
import { AgregarVeterinarioModal } from '../modals/AgregarVeterinario';
import { EditarVeterinarioModal } from '../modals/EditarVeterinario';
import { useLiveData } from '../store/liveData';
import { addVeterinario, addViajante, deleteVeterinario, updateVeterinario, VetRow } from '../lib/repository';
import { FilterRow, SearchField, SelectField } from './Resumen';

/**
 * Maestro rediseñado:
 *  - Header de tabla muted
 *  - Estado como chip (verde/rojo) en el mismo idioma del rediseño
 *  - Botón "Editar" como ghost button con ícono
 */
export const Maestro = () => {
  const veterinarios = useLiveData((s) => s.veterinarios);
  const viajantesDb = useLiveData((s) => s.viajantes);
  const refreshLive = useLiveData((s) => s.refresh);

  const [search, setSearch] = useState('');
  const [filtroViajante, setFiltroViajante] = useState('');
  const [open, setOpen] = useState(false);
  const [vetEditando, setVetEditando] = useState<VetRow | null>(null);
  // Modal de confirmación de borrado. Lo manejamos in-line en esta página
  // (no es lo bastante grande como para justificar un archivo aparte).
  const [vetBorrando, setVetBorrando] = useState<VetRow | null>(null);
  const [borrandoLoading, setBorrandoLoading] = useState(false);
  const [borrandoError, setBorrandoError] = useState<string | null>(null);

  const viajantesNombres = useMemo(
    () => viajantesDb.map((v) => v.nombre).sort(),
    [viajantesDb]
  );

  const filtered = useMemo(() => {
    return veterinarios
      .filter((v) => !search || v.nombre.toLowerCase().includes(search.toLowerCase()))
      .filter((v) => !filtroViajante || v.viajante === filtroViajante);
  }, [veterinarios, search, filtroViajante]);

  const totalMorosos = veterinarios.filter((v) => v.moroso === 1).length;

  const handleSave = async (data: { viajante: string; veterinario: string; saldo: number; localidad: string }) => {
    const viajanteId = await addViajante(data.viajante);
    const result = await addVeterinario({
      nombre: data.veterinario,
      viajanteId,
      saldoInicial: data.saldo,
      localidad: data.localidad,
    });
    if (!result.ok) {
      alert(result.error || 'No se pudo agregar el veterinario.');
      return;
    }
    await refreshLive();
  };

  const handleEdit = async (data: { nombre: string; viajante: string; saldoInicial: number; moroso: boolean; localidad: string }) => {
    if (!vetEditando) return;
    const viajanteId = await addViajante(data.viajante);
    const result = await updateVeterinario(vetEditando.id, {
      nombre: data.nombre,
      viajanteId,
      saldoInicial: data.saldoInicial,
      moroso: data.moroso,
      localidad: data.localidad,
    });
    if (!result.ok) {
      throw new Error(result.error || 'No se pudo editar el veterinario.');
    }
    await refreshLive();
  };

  const handleConfirmDelete = async () => {
    if (!vetBorrando) return;
    setBorrandoLoading(true);
    setBorrandoError(null);
    try {
      const r = await deleteVeterinario(vetBorrando.id);
      if (!r.ok) {
        setBorrandoError(r.error || 'No se pudo borrar.');
        return;
      }
      await refreshLive();
      setVetBorrando(null);
    } catch (e: unknown) {
      setBorrandoError(e instanceof Error ? e.message : String(e));
    } finally {
      setBorrandoLoading(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Datos · Veterinarios"
        title="Veterinarios"
        subtitle={`${veterinarios.length} totales · ${totalMorosos} marcados como moroso`}
        breadcrumb="Veterinarios"
        actions={
          <button onClick={() => setOpen(true)} className="vc-btn-primary">
            <Icon name="plus" size={13} strokeWidth={2.4} /> Agregar veterinario
          </button>
        }
      />

      <div style={{ padding: '24px 32px 40px' }}>
        <div className="flex flex-col" style={{ gap: 14 }}>
          <FilterRow count={filtered.length}>
            <SearchField value={search} onChange={setSearch} />
            <SelectField value={filtroViajante} onChange={setFiltroViajante}>
              <option value="">Todos los viajantes</option>
              {viajantesNombres.map((v) => <option key={v} value={v}>{v}</option>)}
            </SelectField>
          </FilterRow>

          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              borderRadius: 14,
              boxShadow: 'var(--shadow-card)',
              overflow: 'hidden',
            }}
          >
            <table className="w-full tabular" style={{ fontSize: 12.5, borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr>
                  <Th>Viajante</Th>
                  <Th>Veterinario</Th>
                  <Th>Localidad</Th>
                  <Th align="right">Saldo inicial</Th>
                  <Th align="center">Estado</Th>
                  <Th align="center"><span className="vc-no-print"></span></Th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="text-center"
                      style={{
                        padding: '40px 18px', color: 'var(--muted)',
                        fontSize: 13, fontStyle: 'italic',
                      }}
                    >
                      Sin veterinarios que coincidan con los filtros.
                    </td>
                  </tr>
                ) : filtered.map((v, i) => {
                  const moroso = v.moroso === 1;
                  return (
                    <tr
                      key={v.id}
                      style={{
                        transition: 'background 100ms ease',
                        animation: `vc-softIn .25s ${Math.min(i, 20) * 0.015}s cubic-bezier(0.16,1,0.3,1) both`,
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <Td>{v.viajante || '—'}</Td>
                      <Td>
                        <span style={{ color: moroso ? 'var(--negative)' : 'var(--ink)', fontWeight: 500 }}>
                          {v.nombre}
                        </span>
                      </Td>
                      <Td>
                        {v.localidad
                          ? <span style={{ color: 'var(--ink-2)' }}>{v.localidad}</span>
                          : <span style={{ color: 'var(--faded)' }}>—</span>}
                      </Td>
                      <Td align="right">
                        <span className="tabular" style={{ color: 'var(--ink-2)' }}>
                          {fmtAR(v.saldo_inicial)}
                        </span>
                      </Td>
                      <Td align="center">
                        <StatusChip moroso={moroso} />
                      </Td>
                      <Td align="center">
                        <div
                          className="vc-no-print inline-flex items-center"
                          style={{ gap: 6, justifyContent: 'center' }}
                        >
                          <button
                            onClick={() => setVetEditando(v)}
                            title="Editar veterinario"
                            style={{
                              width: 28, height: 28, border: '1px solid var(--line)',
                              background: 'var(--surface)', borderRadius: 6,
                              color: 'var(--muted)', cursor: 'pointer',
                              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                              transition: 'all 100ms ease',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'var(--surface-2)';
                              e.currentTarget.style.color = 'var(--ink)';
                              e.currentTarget.style.borderColor = 'var(--line-strong)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'var(--surface)';
                              e.currentTarget.style.color = 'var(--muted)';
                              e.currentTarget.style.borderColor = 'var(--line)';
                            }}
                          >
                            <Icon name="pencil" size={12} />
                          </button>
                          <button
                            onClick={() => { setVetBorrando(v); setBorrandoError(null); }}
                            title="Borrar veterinario"
                            style={{
                              width: 28, height: 28, border: '1px solid var(--line)',
                              background: 'var(--surface)', borderRadius: 6,
                              color: 'var(--muted)', cursor: 'pointer',
                              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                              transition: 'all 100ms ease',
                            }}
                            // En hover el botón se tiñe de rojo para señalar
                            // que la acción es destructiva (no deshacible).
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'var(--negative-bg)';
                              e.currentTarget.style.color = 'var(--negative)';
                              e.currentTarget.style.borderColor = 'var(--negative-line)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'var(--surface)';
                              e.currentTarget.style.color = 'var(--muted)';
                              e.currentTarget.style.borderColor = 'var(--line)';
                            }}
                          >
                            <Icon name="trash-2" size={12} />
                          </button>
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <AgregarVeterinarioModal
        open={open}
        onClose={() => setOpen(false)}
        onSave={handleSave}
        viajantes={viajantesNombres}
      />

      <EditarVeterinarioModal
        open={vetEditando !== null}
        onClose={() => setVetEditando(null)}
        vet={vetEditando}
        viajantes={viajantesDb}
        onSave={handleEdit}
      />

      {/* Confirmación de borrado. La pongo in-line porque es chico y es
          exclusivo de esta página (otras páginas no borran veterinarios). */}
      <Modal
        open={vetBorrando !== null}
        onClose={() => { if (!borrandoLoading) setVetBorrando(null); }}
        width={460}
      >
        <div
          className="flex items-start"
          style={{
            padding: '16px 22px',
            borderBottom: '1px solid var(--line)',
            background: 'var(--surface)',
            gap: 12,
          }}
        >
          <span
            className="flex items-center justify-center shrink-0"
            style={{
              width: 32, height: 32, borderRadius: 8,
              background: 'var(--negative-bg)', color: 'var(--negative)',
              border: '1px solid var(--negative-line)',
              marginTop: 2,
            }}
          >
            <Icon name="alert-triangle" size={14} strokeWidth={1.9} />
          </span>
          <div>
            <div className="uppercase-meta">Borrar · Veterinarios</div>
            <div
              style={{
                fontSize: 16, fontWeight: 600, color: 'var(--ink)',
                letterSpacing: '-0.01em', marginTop: 1,
              }}
            >
              ¿Borrar este veterinario?
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
              Esta acción no se puede deshacer.
            </div>
          </div>
        </div>

        <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {vetBorrando && (
            <div
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--line-2)',
                borderRadius: 8,
                padding: '12px 14px',
                display: 'flex', flexDirection: 'column', gap: 4,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
                {vetBorrando.nombre}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                Viajante: <span style={{ color: 'var(--ink-2)' }}>{vetBorrando.viajante || 'sin asignar'}</span>
                {' · '}Saldo inicial: <span className="tabular" style={{ color: 'var(--ink-2)' }}>{fmtAR(vetBorrando.saldo_inicial)}</span>
              </div>
            </div>
          )}

          <div
            style={{
              fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.55,
            }}
          >
            Se borra del maestro. Las filas vinculadas (resumen y faltantes) se
            limpian automáticamente. Los pagos que aparezcan en próximas syncs
            con este nombre van a caer en <strong>Sin viajante asignado</strong>{' '}
            hasta que vuelvas a darlo de alta.
          </div>

          {borrandoError && (
            <div
              style={{
                background: 'var(--negative-bg)',
                color: 'var(--negative)',
                border: '1px solid var(--negative-line)',
                borderRadius: 6, padding: '7px 10px',
                fontSize: 12, fontWeight: 500,
              }}
            >
              {borrandoError}
            </div>
          )}
        </div>

        <div
          className="flex items-center justify-end"
          style={{
            padding: '12px 22px',
            background: 'var(--surface-2)',
            borderTop: '1px solid var(--line)',
            gap: 8,
          }}
        >
          <button
            onClick={() => setVetBorrando(null)}
            disabled={borrandoLoading}
            className="vc-btn-ghost"
          >
            Cancelar
          </button>
          {/* El botón "Borrar" reutiliza la clase vc-btn-primary pero forzamos
              fondo y borde rojos para que se lea como destructivo. Mantener
              vc-btn-primary preserva el padding/altura/animación del resto
              de la app. */}
          <button
            onClick={handleConfirmDelete}
            disabled={borrandoLoading}
            className="vc-btn-primary"
            style={{
              background: 'var(--negative)',
              borderColor: 'var(--negative)',
              color: '#fff',
            }}
          >
            {borrandoLoading ? (
              <>
                <Icon name="loader" size={12} style={{ animation: 'vc-spin 0.8s linear infinite' }} />
                Borrando…
              </>
            ) : (
              <>
                <Icon name="trash-2" size={12} strokeWidth={2.4} /> Borrar veterinario
              </>
            )}
          </button>
        </div>
      </Modal>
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

const StatusChip = ({ moroso }: { moroso: boolean }) => (
  <span
    className="inline-flex items-center"
    style={{
      gap: 5,
      padding: '2px 8px',
      borderRadius: 99,
      fontSize: 10.5, fontWeight: 600,
      letterSpacing: '0.04em',
      background: moroso ? 'var(--negative-bg)' : 'var(--positive-bg)',
      color:      moroso ? 'var(--negative)'    : 'var(--positive)',
      border:    `1px solid ${moroso ? 'var(--negative-line)' : 'var(--positive-line)'}`,
    }}
  >
    <span
      style={{
        width: 5, height: 5, borderRadius: 99,
        background: moroso ? 'var(--negative)' : 'var(--positive)',
      }}
    />
    {moroso ? 'Moroso' : 'Activo'}
  </span>
);
