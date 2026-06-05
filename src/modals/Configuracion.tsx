import { useEffect, useRef, useState } from 'react';
import { Modal } from '../components/Modal';
import { Icon } from '../components/Icon';
import { useConfig } from '../store/config';
import { useUpdater } from '../store/updater';
import { isTauri } from '../lib/db';

interface ConfigModalProps {
  open: boolean;
  onClose: () => void;
}

type TabKey = 'general' | 'drive' | 'morosos' | 'avanzado';

const TABS: Array<[TabKey, string, string]> = [
  ['general', 'General', 'sliders-horizontal'],
  ['drive', 'Carpetas Drive', 'folder'],
  ['morosos', 'Morosos', 'alert-octagon'],
  ['avanzado', 'Avanzado', 'wrench'],
];

/**
 * Modal de configuración rediseñado.
 * Mantiene los 4 tabs, todos los handlers de useConfig() y las acciones
 * destructivas con confirmación inline.
 */
export const ConfigModal = ({ open, onClose }: ConfigModalProps) => {
  const [tab, setTab] = useState<TabKey>('general');
  return (
    <Modal open={open} onClose={onClose} width={780}>
      {/* Header con tabs integrados */}
      <div style={{ background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
        <div
          className="flex items-start justify-between"
          style={{ padding: '16px 22px 0', gap: 12 }}
        >
          <div className="flex items-start" style={{ gap: 12 }}>
            <span
              className="flex items-center justify-center shrink-0"
              style={{
                width: 32, height: 32, borderRadius: 8,
                background: 'var(--brand-soft)', color: 'var(--brand)',
                border: '1px solid var(--brand-line)',
                marginTop: 2,
              }}
            >
              <Icon name="settings-2" size={14} strokeWidth={1.9} />
            </span>
            <div>
              <div className="uppercase-meta">Sistema</div>
              <div
                style={{
                  fontSize: 16, fontWeight: 600, color: 'var(--ink)',
                  letterSpacing: '-0.01em', marginTop: 1,
                }}
              >
                Configuración
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                Cambios se guardan automáticamente
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              width: 30, height: 30, border: '1px solid var(--line)',
              background: 'var(--surface)', borderRadius: 6,
              color: 'var(--muted)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Icon name="x" size={14} />
          </button>
        </div>
        <div className="flex items-center" style={{ gap: 0, padding: '14px 22px 0' }}>
          {TABS.map(([k, l, i]) => {
            const active = tab === k;
            return (
              <button
                key={k}
                onClick={() => setTab(k)}
                style={{
                  position: 'relative',
                  height: 34,
                  padding: '0 14px',
                  background: 'transparent', border: 'none',
                  fontSize: 12.5, fontWeight: active ? 600 : 500,
                  color: active ? 'var(--ink)' : 'var(--muted)',
                  cursor: 'pointer',
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  fontFamily: 'var(--font-sans)',
                  transition: 'color 100ms ease',
                }}
              >
                <Icon name={i} size={12} style={{ color: active ? 'var(--brand)' : 'var(--muted)' }} />
                {l}
                {active && (
                  <span
                    style={{
                      position: 'absolute',
                      left: 12, right: 12,
                      bottom: -1, height: 2,
                      background: 'var(--brand)', borderRadius: 99,
                      animation: 'vc-fadeUp .15s cubic-bezier(0.32,0.72,0,1) both',
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div
        className="scroll-thin"
        style={{
          padding: '20px 22px',
          maxHeight: '60vh',
          overflow: 'auto',
          background: 'var(--surface)',
        }}
      >
        {tab === 'general' && <TabGeneral />}
        {tab === 'drive' && <TabDrive />}
        {tab === 'morosos' && <TabMorosos />}
        {tab === 'avanzado' && <TabAvanzado onAfterAction={onClose} />}
      </div>

      {/* Footer */}
      <div
        className="flex items-center justify-between"
        style={{
          padding: '12px 22px',
          background: 'var(--surface-2)',
          borderTop: '1px solid var(--line)',
        }}
      >
        <div
          className="flex items-center"
          style={{ gap: 6, fontSize: 11, color: 'var(--muted)' }}
        >
          <span style={{ width: 6, height: 6, borderRadius: 99, background: 'var(--positive)' }} />
          Cambios sincronizados
        </div>
        <div className="flex items-center" style={{ gap: 8 }}>
          <button onClick={onClose} className="vc-btn-ghost">Cerrar</button>
          <button onClick={onClose} className="vc-btn-primary">Guardar y cerrar</button>
        </div>
      </div>
    </Modal>
  );
};

/* ───────────── TAB: GENERAL ───────────── */

const TabGeneral = () => {
  const {
    labName, userName, theme, compact, notifications,
    setLabName, setUserName, toggleTheme, setCompact, setNotifications,
  } = useConfig();

  return (
    <div className="flex flex-col" style={{ gap: 16, animation: 'vc-fadeOnly .15s ease-out both' }}>
      <Field
        label="Nombre del laboratorio"
        hint="Aparece en el sidebar y en el saludo de la pantalla de inicio."
      >
        <input
          type="text"
          value={labName}
          onChange={(e) => setLabName(e.target.value)}
          className="vc-input"
        />
      </Field>

      <Field label="Tu nombre" hint="Se muestra en el saludo de bienvenida.">
        <input
          type="text"
          value={userName}
          onChange={(e) => setUserName(e.target.value)}
          className="vc-input"
        />
      </Field>

      <ToggleRow
        icon="moon"
        title="Modo oscuro"
        desc="Cambia toda la app a tema oscuro. Más cómodo de noche."
        value={theme === 'dark'}
        onChange={toggleTheme}
      />
      <ToggleRow
        icon="layout-list"
        title="Modo compacto"
        desc="Reduce el espaciado en tablas para ver más filas a la vez."
        value={compact}
        onChange={() => setCompact(!compact)}
      />
      <ToggleRow
        icon="bell"
        title="Notificaciones"
        desc="Avisos al terminar una sincronización o cuando hay errores."
        value={notifications}
        onChange={() => setNotifications(!notifications)}
      />
    </div>
  );
};

/* ───────────── TAB: DRIVE ───────────── */

const TabDrive = () => {
  const {
    driveFolderResumenes, driveFolderCobranzas,
    driveAccountEmail, driveProjectId, driveCredentialsConfigured,
    setDriveFolders, setDriveCredentials, clearDriveCredentials,
  } = useConfig();
  const [resumenes, setResumenes] = useState(driveFolderResumenes);
  const [cobranzas, setCobranzas] = useState(driveFolderCobranzas);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'err'; msg: string } | null>(null);

  const save = () => setDriveFolders(resumenes, cobranzas);
  const driveUrl = (id: string) => id ? `https://drive.google.com/drive/folders/${id}` : '#';

  const handleFile = async (file: File) => {
    setBusy(true);
    setFeedback(null);
    try {
      const text = await file.text();
      const drive = await import('../lib/drive');
      const info = await drive.validateCredentials(text);
      if (!info.valid) throw new Error('Las credenciales no son válidas.');
      await drive.testConnection(text);
      await setDriveCredentials(text, info.clientEmail, info.projectId);
      setFeedback({ tipo: 'ok', msg: `Conectado como ${info.clientEmail}` });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setFeedback({ tipo: 'err', msg });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm('¿Desconectar Drive? Vas a tener que volver a pegar el JSON de la service account.')) return;
    await clearDriveCredentials();
    setFeedback(null);
  };

  return (
    <div className="flex flex-col" style={{ gap: 16, animation: 'vc-fadeOnly .15s ease-out both' }}>
      {/* Estado de conexión */}
      {driveCredentialsConfigured ? (
        <div
          className="flex items-center"
          style={{
            gap: 12, padding: '12px 14px',
            background: 'var(--positive-bg)',
            border: '1px solid var(--positive-line)',
            borderRadius: 10,
          }}
        >
          <span
            className="flex items-center justify-center shrink-0"
            style={{
              width: 32, height: 32, borderRadius: 8,
              background: 'var(--positive)', color: '#fff',
            }}
          >
            <Icon name="check-circle-2" size={15} strokeWidth={2.2} />
          </span>
          <div className="flex-1 min-w-0">
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--positive)' }}>
              Drive conectado
            </div>
            <div className="mono truncate" style={{ fontSize: 11, color: 'var(--positive)' }}>
              {driveAccountEmail}
            </div>
            {driveProjectId && (
              <div style={{ fontSize: 10.5, color: 'var(--positive)', opacity: 0.85 }}>
                proyecto: {driveProjectId}
              </div>
            )}
          </div>
          <button onClick={handleDisconnect} className="vc-btn-ghost">Desconectar</button>
        </div>
      ) : (
        <CredentialsUploader busy={busy} onFile={handleFile} />
      )}

      {feedback && (
        <div
          style={{
            padding: '8px 12px', borderRadius: 6,
            fontSize: 12, fontWeight: 500,
            background: feedback.tipo === 'ok' ? 'var(--positive-bg)' : 'var(--negative-bg)',
            color: feedback.tipo === 'ok' ? 'var(--positive)' : 'var(--negative)',
            border: `1px solid ${feedback.tipo === 'ok' ? 'var(--positive-line)' : 'var(--negative-line)'}`,
          }}
        >
          {feedback.tipo === 'ok' ? '✓ ' : '✗ '}{feedback.msg}
        </div>
      )}

      <Field
        label="ID de carpeta · Resúmenes de cuenta"
        hint="El ID es lo que aparece en la URL de Drive después de /folders/."
      >
        <DriveIdRow value={resumenes} onChange={setResumenes} onBlur={save} url={driveUrl(resumenes)} />
      </Field>

      <Field
        label="ID de carpeta · Cobranzas / pagos"
        hint="Donde caen los archivos de pagos cobrados."
      >
        <DriveIdRow value={cobranzas} onChange={setCobranzas} onBlur={save} url={driveUrl(cobranzas)} />
      </Field>
    </div>
  );
};

const DriveIdRow = ({
  value, onChange, onBlur, url,
}: { value: string; onChange: (v: string) => void; onBlur: () => void; url: string }) => (
  <div className="flex items-center" style={{ gap: 8 }}>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      className="vc-input mono"
      style={{ flex: 1, fontSize: 12 }}
    />
    {value ? (
      <a
        href={url} target="_blank" rel="noreferrer"
        className="vc-btn-primary"
        style={{ textDecoration: 'none', height: 38 }}
      >
        <Icon name="external-link" size={13} /> Abrir
      </a>
    ) : (
      <span
        className="inline-flex items-center"
        style={{
          gap: 6, height: 38, padding: '0 14px',
          background: 'var(--surface-3)',
          color: 'var(--faded)',
          fontSize: 12.5, fontWeight: 500,
          border: '1px solid var(--line)', borderRadius: 'var(--r)',
        }}
      >
        <Icon name="external-link" size={13} /> Abrir
      </span>
    )}
  </div>
);

const CredentialsUploader = ({ busy, onFile }: { busy: boolean; onFile: (f: File) => void }) => {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      onClick={() => !busy && inputRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className="flex items-center"
      style={{
        gap: 14, padding: '18px 20px',
        border: `2px dashed ${drag ? 'var(--brand)' : 'var(--line-strong)'}`,
        borderRadius: 12,
        background: drag ? 'var(--brand-soft)' : 'var(--surface-2)',
        cursor: busy ? 'wait' : 'pointer',
        opacity: busy ? 0.65 : 1,
        transition: 'all 100ms ease',
      }}
    >
      <span
        className="flex items-center justify-center shrink-0"
        style={{
          width: 40, height: 40, borderRadius: 10,
          background: 'var(--brand-soft)', color: 'var(--brand)',
          border: '1px solid var(--brand-line)',
        }}
      >
        <Icon
          name={busy ? 'loader' : 'upload-cloud'}
          size={18}
          style={busy ? { animation: 'vc-spin 0.8s linear infinite' } : undefined}
        />
      </span>
      <div className="flex-1 min-w-0">
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
          {busy ? 'Verificando con Google…' : 'Pegá el JSON de la service account'}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
          {busy
            ? 'Esto puede tardar unos segundos.'
            : 'Arrastrá el archivo .json acá o hacé click para elegirlo.'}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
};

/* ───────────── TAB: MOROSOS ───────────── */

const TabMorosos = () => {
  const { morosos, addMoroso, removeMoroso } = useConfig();
  const [nuevo, setNuevo] = useState('');

  const handleAdd = () => {
    const v = nuevo.trim();
    if (v) {
      addMoroso(v);
      setNuevo('');
    }
  };

  return (
    <div className="flex flex-col" style={{ gap: 14, animation: 'vc-fadeOnly .15s ease-out both' }}>
      <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
        Los morosos se resaltan en color en las tablas y aparecen separados en el reporte PDF.
      </div>

      <div className="flex items-center" style={{ gap: 8 }}>
        <input
          type="text"
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          placeholder="Nombre del veterinario (ej. PEREZ JUAN)"
          className="vc-input"
          style={{ flex: 1 }}
        />
        <button
          onClick={handleAdd}
          className="inline-flex items-center"
          style={{
            gap: 6, height: 38, padding: '0 14px',
            background: 'var(--negative)', color: '#fff',
            border: '1px solid var(--negative)', borderRadius: 'var(--r)',
            fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
            fontFamily: 'var(--font-sans)',
          }}
        >
          <Icon name="plus" size={13} strokeWidth={2.4} /> Agregar
        </button>
      </div>

      <div
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        {morosos.length === 0 ? (
          <div className="text-center" style={{ padding: '24px 18px', color: 'var(--muted)', fontSize: 12.5 }}>
            No hay veterinarios marcados como morosos.
          </div>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {morosos.map((m, i) => (
              <li
                key={m}
                className="flex items-center justify-between"
                style={{
                  padding: '9px 14px',
                  borderBottom: i === morosos.length - 1 ? 'none' : '1px solid var(--line-2)',
                  transition: 'background 100ms ease',
                  animation: `vc-fadeUp .2s ${i * 0.02}s cubic-bezier(0.16,1,0.3,1) both`,
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-2)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <div className="flex items-center" style={{ gap: 10 }}>
                  <span style={{ width: 6, height: 6, borderRadius: 99, background: 'var(--negative)' }} />
                  <span style={{ fontSize: 13, color: 'var(--ink)', fontWeight: 500 }}>{m}</span>
                </div>
                <button
                  onClick={() => removeMoroso(m)}
                  style={{
                    width: 26, height: 26, border: 'none', background: 'transparent',
                    color: 'var(--muted)', cursor: 'pointer', borderRadius: 6,
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    transition: 'all 100ms ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--negative-bg)';
                    e.currentTarget.style.color = 'var(--negative)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                    e.currentTarget.style.color = 'var(--muted)';
                  }}
                >
                  <Icon name="x" size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={{ fontSize: 11, color: 'var(--faded)' }}>
        {morosos.length} veterinario(s) marcados como moroso.
      </div>
    </div>
  );
};

/* ───────────── TAB: AVANZADO ───────────── */

/** Tarjeta de "Buscar actualizaciones" en el tab Avanzado. */
const BuscarActualizaciones = () => {
  const { status, version, error, check, install } = useUpdater();
  const [appVersion, setAppVersion] = useState<string>('');

  useEffect(() => {
    if (!isTauri()) return;
    import('@tauri-apps/api/app')
      .then((m) => m.getVersion())
      .then(setAppVersion)
      .catch(() => {});
  }, []);

  const checking = status === 'checking';
  const descargando = status === 'downloading' || status === 'installing';

  let feedback: { tone: 'positive' | 'attention' | 'negative'; text: string } | null = null;
  if (status === 'uptodate') feedback = { tone: 'positive', text: 'Estás usando la última versión.' };
  else if (status === 'available') feedback = { tone: 'attention', text: `Versión ${version} disponible.` };
  else if (status === 'error') feedback = { tone: 'negative', text: error || 'No se pudo chequear.' };

  const fb = feedback && {
    positive: { color: 'var(--positive)', bg: 'var(--positive-bg)', line: 'var(--positive-line)' },
    attention: { color: 'var(--attention)', bg: 'var(--attention-bg)', line: 'var(--attention-line)' },
    negative: { color: 'var(--negative)', bg: 'var(--negative-bg)', line: 'var(--negative-line)' },
  }[feedback.tone];

  return (
    <div
      className="flex items-center"
      style={{
        padding: '12px 14px', gap: 14,
        background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10,
      }}
    >
      <span
        className="flex items-center justify-center shrink-0"
        style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--brand-soft)', color: 'var(--brand)', border: '1px solid var(--brand-line)' }}
      >
        <Icon name="download-cloud" size={16} />
      </span>
      <div className="flex-1 min-w-0">
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>Actualizaciones</div>
        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 1, lineHeight: 1.4 }}>
          {appVersion ? `Versión instalada: ${appVersion}.` : ''} Se chequea sola al abrir; también podés buscar ahora.
        </div>
        {feedback && fb && (
          <div
            style={{
              marginTop: 6, display: 'inline-block',
              fontSize: 11, fontWeight: 600,
              color: fb.color, background: fb.bg, border: `1px solid ${fb.line}`,
              padding: '2px 8px', borderRadius: 4,
            }}
          >
            {feedback.text}
          </div>
        )}
      </div>
      {status === 'available' ? (
        <button
          onClick={install}
          style={{
            height: 32, padding: '0 12px', background: 'var(--brand)', color: '#fff',
            border: '1px solid var(--brand)', borderRadius: 'var(--r)',
            fontSize: 12, fontWeight: 600, fontFamily: 'var(--font-sans)', cursor: 'pointer', whiteSpace: 'nowrap',
          }}
        >
          Actualizar ahora
        </button>
      ) : (
        <button
          onClick={() => check()}
          disabled={checking || descargando}
          className="vc-btn-ghost"
          style={{ whiteSpace: 'nowrap' }}
        >
          {checking ? (
            <><Icon name="loader" size={12} style={{ animation: 'vc-spin 0.8s linear infinite' }} /> Buscando…</>
          ) : 'Buscar ahora'}
        </button>
      )}
    </div>
  );
};

const TabAvanzado = ({ onAfterAction }: { onAfterAction: () => void }) => {
  const { resetMorosos, resetAll } = useConfig();
  const [confirm, setConfirm] = useState<string | null>(null);

  const limpiarCache = async () => {
    try {
      const { clearArchivosProcesados } = await import('../lib/repository');
      const n = await clearArchivosProcesados();
      alert(`Caché limpiada (${n} archivo${n === 1 ? '' : 's'}). La próxima sincronización va a reprocesar TODO desde cero (sin borrar datos).`);
    } catch (e) {
      alert('Error al limpiar caché: ' + (e instanceof Error ? e.message : String(e)));
    }
  };

  const actions = [
    { i: 'database',       t: 'Limpiar caché',                         d: 'Borra el registro de archivos ya procesados y fuerza reproceso completo en la próxima sync (no borra datos).', btn: 'Limpiar',     tone: 'neutral', onClick: limpiarCache },
    { i: 'rotate-ccw',     t: 'Resetear morosos',                       d: 'Vacía la lista de veterinarios marcados como morosos. Reversible.',            btn: 'Resetear',    tone: 'warn',    onClick: () => setConfirm('morosos') },
    { i: 'download-cloud', t: 'Exportar base de datos',                 d: 'Descarga un .zip con todos los datos crudos para backup.',                     btn: 'Exportar',    tone: 'primary', onClick: () => alert('Backup exportado (mock).') },
    { i: 'shield-alert',   t: 'Restaurar configuración por defecto',    d: 'Vuelve la configuración al estado inicial. No borra datos de operación.',      btn: 'Restaurar',   tone: 'warn',    onClick: () => setConfirm('all') },
    { i: 'database-zap',   t: 'Resetear base de datos completa',        d: 'Borra TODOS los datos (vets, pagos, snapshots, logs). La app vuelve a sembrar los datos iniciales al reiniciar. Irreversible.', btn: 'Resetear DB', tone: 'danger',  onClick: () => setConfirm('database') },
  ] as const;

  const exec = async () => {
    if (confirm === 'morosos') resetMorosos();
    if (confirm === 'all') { resetAll(); onAfterAction(); }
    if (confirm === 'database') {
      try {
        const { resetDatabase } = await import('../lib/repository');
        await resetDatabase();
        alert('Base de datos reseteada. La app va a recargarse para volver a sembrar los datos iniciales.');
        location.reload();
      } catch (e) {
        alert('Error al resetear: ' + (e instanceof Error ? e.message : String(e)));
      }
    }
    setConfirm(null);
  };

  const toneColors: Record<string, { color: string; bg: string; line: string; btnBg: string; btnHover: string }> = {
    danger:  { color: 'var(--negative)',  bg: 'var(--negative-bg)',  line: 'var(--negative-line)',  btnBg: 'var(--negative)',  btnHover: '#7B2424' },
    warn:    { color: 'var(--attention)', bg: 'var(--attention-bg)', line: 'var(--attention-line)', btnBg: 'var(--attention)', btnHover: '#76480C' },
    primary: { color: 'var(--brand)',     bg: 'var(--brand-soft)',   line: 'var(--brand-line)',     btnBg: 'var(--brand)',     btnHover: 'var(--brand-hover)' },
    neutral: { color: 'var(--ink-2)',     bg: 'var(--surface-3)',    line: 'var(--line)',           btnBg: 'var(--ink)',       btnHover: '#232936' },
  };

  return (
    <div className="flex flex-col" style={{ gap: 10, animation: 'vc-fadeOnly .15s ease-out both' }}>
      <BuscarActualizaciones />

      {actions.map((a, i) => {
        const c = toneColors[a.tone];
        const isGhost = a.tone === 'neutral';
        return (
          <div
            key={a.t}
            className="flex items-center"
            style={{
              padding: '12px 14px', gap: 14,
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              borderRadius: 10,
              animation: `vc-fadeUp .25s ${i * 0.03}s cubic-bezier(0.16,1,0.3,1) both`,
            }}
          >
            <span
              className="flex items-center justify-center shrink-0"
              style={{
                width: 36, height: 36, borderRadius: 8,
                background: c.bg, color: c.color,
                border: `1px solid ${c.line}`,
              }}
            >
              <Icon name={a.i} size={16} />
            </span>
            <div className="flex-1 min-w-0">
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{a.t}</div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 1, lineHeight: 1.4 }}>
                {a.d}
              </div>
            </div>
            <button
              onClick={a.onClick}
              className={isGhost ? 'vc-btn-ghost' : ''}
              style={isGhost ? undefined : {
                height: 32, padding: '0 12px',
                background: c.btnBg, color: '#fff',
                border: `1px solid ${c.btnBg}`,
                borderRadius: 'var(--r)',
                fontSize: 12, fontWeight: 600,
                fontFamily: 'var(--font-sans)',
                cursor: 'pointer', whiteSpace: 'nowrap',
              }}
            >
              {a.btn}
            </button>
          </div>
        );
      })}

      {/* Confirmación inline */}
      {confirm && (
        <div
          className="flex items-center"
          style={{
            gap: 10,
            padding: '12px 14px',
            border: `2px solid ${confirm === 'database' ? 'var(--negative)' : 'var(--attention)'}`,
            background: confirm === 'database' ? 'var(--negative-bg)' : 'var(--attention-bg)',
            borderRadius: 10,
            animation: 'vc-fadeUp .2s cubic-bezier(0.16,1,0.3,1) both',
          }}
        >
          <Icon
            name="alert-triangle"
            size={18}
            style={{ color: confirm === 'database' ? 'var(--negative)' : 'var(--attention)', flexShrink: 0 }}
          />
          <div
            className="flex-1"
            style={{
              fontSize: 12.5, fontWeight: 500,
              color: confirm === 'database' ? 'var(--negative)' : 'var(--attention)',
              lineHeight: 1.4,
            }}
          >
            {confirm === 'morosos'
              ? '¿Borrar la lista de morosos?'
              : confirm === 'all'
              ? '¿Restaurar TODA la configuración a valores por defecto?'
              : '⚠ Esto borra todos los datos: vets, snapshots, logs, todo. La app se reinicia y vuelve a sembrar. ¿Seguro?'}
          </div>
          <button
            onClick={() => setConfirm(null)}
            style={{
              height: 30, padding: '0 12px',
              background: '#fff',
              border: `1px solid ${confirm === 'database' ? 'var(--negative)' : 'var(--attention)'}`,
              borderRadius: 6,
              fontSize: 12, fontWeight: 600,
              color: confirm === 'database' ? 'var(--negative)' : 'var(--attention)',
              cursor: 'pointer', whiteSpace: 'nowrap',
              fontFamily: 'var(--font-sans)',
            }}
          >
            Cancelar
          </button>
          <button
            onClick={exec}
            style={{
              height: 30, padding: '0 12px',
              background: confirm === 'database' ? 'var(--negative)' : 'var(--attention)',
              color: '#fff', border: 'none', borderRadius: 6,
              fontSize: 12, fontWeight: 600,
              cursor: 'pointer', whiteSpace: 'nowrap',
              fontFamily: 'var(--font-sans)',
            }}
          >
            Sí, hacerlo
          </button>
        </div>
      )}
    </div>
  );
};

/* ───────────── helpers de UI ───────────── */

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <div>
    <label className="uppercase-meta" style={{ display: 'block', marginBottom: 5 }}>{label}</label>
    {children}
    {hint && <div style={{ fontSize: 11, color: 'var(--faded)', marginTop: 5 }}>{hint}</div>}
  </div>
);

const ToggleRow = ({
  icon, title, desc, value, onChange,
}: { icon: string; title: string; desc: string; value: boolean; onChange: () => void }) => (
  <div
    className="flex items-center"
    style={{
      gap: 14, padding: '12px 14px',
      background: 'var(--surface)',
      border: '1px solid var(--line)',
      borderRadius: 10,
    }}
  >
    <span
      className="flex items-center justify-center shrink-0"
      style={{
        width: 32, height: 32, borderRadius: 8,
        background: 'var(--surface-2)', color: 'var(--ink-2)',
        border: '1px solid var(--line)',
      }}
    >
      <Icon name={icon} size={14} />
    </span>
    <div className="flex-1 min-w-0">
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{title}</div>
      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 1, lineHeight: 1.4 }}>{desc}</div>
    </div>
    <button
      role="switch"
      aria-checked={value}
      onClick={onChange}
      style={{
        position: 'relative',
        width: 38, height: 22,
        borderRadius: 99, border: 'none', cursor: 'pointer',
        background: value ? 'var(--brand)' : 'var(--line-strong)',
        transition: 'background 120ms ease',
        flexShrink: 0,
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 2,
          left: value ? 18 : 2,
          width: 18, height: 18,
          borderRadius: 99,
          background: '#fff',
          boxShadow: '0 1px 2px rgba(0,0,0,0.18)',
          transition: 'left 120ms ease',
        }}
      />
    </button>
  </div>
);
