/**
 * Página de Login — rediseño paper-warm.
 *
 * El anterior: split + aurora + 5 blobs morfeantes + waves SVG + 6 sparkles
 * + aura reactiva + glassmorphism + serif italic 68px.
 * Este: panel centrado, fondo papel-warm con un patrón sutil de cuadrícula
 * contable, branding chico y digno, formulario limpio. 10 segundos para entender.
 *
 * Comportamiento (idéntico al anterior):
 *   - Valida usuario (≥ 3 chars) y contraseña (≥ 4 chars) localmente
 *   - El botón "Ingresar" tira un spinner ~1.5s y luego intenta autenticar
 *   - Si OK → marca sesión en el store y la app salta a "/"
 *   - Si falla → muestra error inline y queda en login
 *
 * Credenciales por defecto: vetcontable / 0320 (cambiables en `lib/auth.ts`).
 */

import { useState, useRef, FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useSession } from '../store/session';
import { validateCredentials } from '../lib/auth';
import { Icon } from '../components/Icon';

export const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        minHeight: '100vh',
        background: 'var(--bg)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Patrón sutil — cuadrícula de cuaderno contable, casi invisible */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `
            linear-gradient(to right, rgba(21, 50, 79, 0.025) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(21, 50, 79, 0.025) 1px, transparent 1px)
          `,
          backgroundSize: '32px 32px',
          backgroundPosition: 'center',
          pointerEvents: 'none',
        }}
      />

      {/* Marca arriba a la izq — sin protagonismo */}
      <div
        className="flex items-center"
        style={{
          position: 'absolute',
          top: 28, left: 32,
          gap: 10, zIndex: 2,
        }}
      >
        <img
          src="/logo-vetcobranzas.png"
          alt="Dorronsoro"
          style={{
            width: 30, height: 30, borderRadius: 8,
            objectFit: 'contain',
          }}
        />
        <div style={{ lineHeight: 1.2 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
            Laboratorio Dorronsoro
          </div>
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
            Sistema veterinario contable
          </div>
        </div>
      </div>

      {/* Card centrada */}
      <div
        className="flex-1 flex flex-col items-center justify-center"
        style={{ position: 'relative', zIndex: 1, gap: 20, padding: 32 }}
      >
        <LoginForm onSuccess={() => navigate(from, { replace: true })} />

        {/* Meta info abajo */}
        <div
          className="flex items-center"
          style={{ gap: 10, fontSize: 11, color: 'var(--muted)' }}
        >
          <span>© 2026 Laboratorio Dorronsoro</span>
          <span style={{ width: 3, height: 3, borderRadius: 99, background: 'var(--faded)' }} />
          <span>Desarrollado por Santangelo L.</span>
        </div>
      </div>
    </div>
  );
};

interface LoginFormProps {
  onSuccess: () => void;
}

const LoginForm = ({ onSuccess }: LoginFormProps) => {
  const [user, setUser] = useState('');
  const [pwd, setPwd] = useState('');
  const [show, setShow] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const pwdRef = useRef<HTMLInputElement>(null);

  const login = useSession((s) => s.login);

  const userValid = user.trim().length >= 3;
  const pwdValid = pwd.length >= 4;
  const canSubmit = userValid && pwdValid && !submitting;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    if (!canSubmit) {
      if (!userValid) setError('Ingresá tu usuario.');
      else if (!pwdValid) setError('Tu contraseña debe tener al menos 4 caracteres.');
      return;
    }
    setSubmitting(true);
    // Pausa para que el spinner se vea — UX deliberado del diseño original (1.5s).
    setTimeout(async () => {
      try {
        const ok = await validateCredentials(user.trim(), pwd);
        setSubmitting(false);
        if (ok) {
          login(user.trim());
          onSuccess();
        } else {
          setError('Credenciales incorrectas. Verificá con el administrador.');
        }
      } catch (err: unknown) {
        setSubmitting(false);
        const msg = err instanceof Error ? err.message : String(err);
        setError(`Error inesperado: ${msg}`);
      }
    }, 1500);
  };

  return (
    <div
      style={{
        width: 440,
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 14,
        padding: '34px 36px 28px',
        boxShadow: 'var(--shadow-lift)',
      }}
    >
      <div style={{ marginBottom: 26 }}>
        <div className="uppercase-meta" style={{ marginBottom: 6 }}>Iniciar sesión</div>
        <h1
          style={{
            margin: 0,
            fontSize: 24,
            fontWeight: 600,
            color: 'var(--ink)',
            letterSpacing: '-0.015em',
            lineHeight: 1.15,
          }}
        >
          Ingresá a tu cuenta
        </h1>
        <p
          style={{
            margin: '6px 0 0',
            fontSize: 13,
            color: 'var(--muted)',
            lineHeight: 1.45,
          }}
        >
          Bienvenida de vuelta. Usá tu usuario administrativo.
        </p>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col" style={{ gap: 12 }}>
        <FieldLabel label="Usuario">
          <FieldBox>
            <Icon name="user" size={15} style={{ color: 'var(--muted)', marginRight: 8, flexShrink: 0 }} />
            <input
              type="text"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              onKeyDown={(e) => {
                // Enter en usuario: no envía el form, salta a contraseña.
                if (e.key === 'Enter') {
                  e.preventDefault();
                  pwdRef.current?.focus();
                }
              }}
              placeholder="Ingrese su usuario"
              autoComplete="username"
              aria-label="Usuario"
              autoFocus
              style={inputResetStyle}
            />
          </FieldBox>
        </FieldLabel>

        <FieldLabel label="Contraseña">
          <FieldBox>
            <Icon name="lock" size={15} style={{ color: 'var(--muted)', marginRight: 8, flexShrink: 0 }} />
            <input
              ref={pwdRef}
              type={show ? 'text' : 'password'}
              value={pwd}
              onChange={(e) => setPwd(e.target.value)}
              placeholder="Ingrese su clave"
              autoComplete="current-password"
              aria-label="Contraseña"
              style={inputResetStyle}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              tabIndex={-1}
              style={{
                width: 26, height: 26, border: 'none',
                background: 'transparent', color: 'var(--muted)',
                cursor: 'pointer', display: 'flex',
                alignItems: 'center', justifyContent: 'center', borderRadius: 4,
              }}
            >
              <Icon name={show ? 'eye-off' : 'eye'} size={15} />
            </button>
          </FieldBox>
        </FieldLabel>

        {error && (
          <div
            style={{
              fontSize: 12,
              color: 'var(--negative)',
              background: 'var(--negative-bg)',
              border: '1px solid var(--negative-line)',
              borderRadius: 6,
              padding: '8px 10px',
              animation: 'vc-fadeUp .2s cubic-bezier(0.16,1,0.3,1) both',
            }}
          >
            ⚠ {error}
          </div>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          style={{
            marginTop: 8,
            height: 44,
            background: canSubmit ? 'var(--ink)' : 'var(--surface-3)',
            color: canSubmit ? 'var(--bg)' : 'var(--faded)',
            border: 'none',
            borderRadius: 'var(--r)',
            fontSize: 14, fontWeight: 600,
            fontFamily: 'var(--font-sans)',
            cursor: canSubmit ? 'pointer' : 'not-allowed',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: 8,
            transition: 'background 120ms ease',
          }}
        >
          {submitting ? (
            <>
              <svg
                width="18" height="18" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"
                style={{ animation: 'vc-spin 0.8s linear infinite' }}
              >
                <path d="M21 12a9 9 0 1 1-6.2-8.55" />
              </svg>
              <span>Verificando…</span>
            </>
          ) : (
            <>
              <span>Ingresar al sistema</span>
              <Icon name="arrow-right" size={15} strokeWidth={2} />
            </>
          )}
        </button>
      </form>
    </div>
  );
};

const FieldLabel = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label style={{ display: 'block' }}>
    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-2)', marginBottom: 5 }}>
      {label}
    </div>
    {children}
  </label>
);

const FieldBox = ({ children }: { children: React.ReactNode }) => (
  <div
    className="flex items-center"
    style={{
      height: 44,
      border: '1px solid var(--line)',
      background: 'var(--surface)',
      borderRadius: 'var(--r)',
      padding: '0 12px',
      transition: 'border-color 120ms ease, box-shadow 120ms ease',
    }}
    onFocus={(e) => {
      const t = e.currentTarget;
      t.style.borderColor = 'var(--brand)';
      t.style.boxShadow = '0 0 0 3px var(--brand-soft)';
    }}
    onBlur={(e) => {
      const t = e.currentTarget;
      t.style.borderColor = 'var(--line)';
      t.style.boxShadow = 'none';
    }}
  >
    {children}
  </div>
);

const inputResetStyle: React.CSSProperties = {
  border: 'none', outline: 'none', background: 'transparent',
  flex: 1, fontSize: 13.5, color: 'var(--ink)',
  fontFamily: 'var(--font-sans)', minWidth: 0,
};
