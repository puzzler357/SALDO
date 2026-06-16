import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Icon } from '../../components/Icons';

/* ─────────────────────────────────────────
   PIN Dot indicator
───────────────────────────────────────── */
function PinDots({ length, filled }: { length: number; filled: number }) {
  return (
    <div
      className="flex items-center justify-center gap-4"
      role="img"
      aria-label={`PIN: ${filled} of ${length} digits entered`}
    >
      {Array.from({ length }).map((_, i) => (
        <span
          key={i}
          style={{
            display: 'block',
            width: 14,
            height: 14,
            borderRadius: '50%',
            border: `2px solid ${i < filled ? 'var(--iris)' : 'var(--border-strong)'}`,
            background: i < filled ? 'var(--iris)' : 'transparent',
            transform: i < filled ? 'scale(1.15)' : 'scale(1)',
            transition: 'all var(--dur-base) var(--ease-emphatic)',
            boxShadow: i < filled ? '0 0 0 3px var(--iris-soft)' : 'none',
          }}
        />
      ))}
    </div>
  );
}

/* ─────────────────────────────────────────
   Numpad button
───────────────────────────────────────── */
function NumKey({
  label,
  onClick,
  children,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  children?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      style={{
        height: 56,
        borderRadius: 'var(--radius-lg)',
        background: 'var(--bg-sunken)',
        border: '1px solid var(--border-hair)',
        color: 'var(--text-1)',
        fontSize: 20,
        fontWeight: 600,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.4 : 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'background var(--dur-fast), transform var(--dur-fast)',
        WebkitTapHighlightColor: 'transparent',
        userSelect: 'none',
      }}
      onMouseDown={(e) => {
        if (disabled) return;
        (e.currentTarget as HTMLButtonElement).style.transform = 'scale(.95)';
        (e.currentTarget as HTMLButtonElement).style.background = 'var(--border-hair)';
      }}
      onMouseUp={(e) => {
        (e.currentTarget as HTMLButtonElement).style.transform = '';
        (e.currentTarget as HTMLButtonElement).style.background = '';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.transform = '';
        (e.currentTarget as HTMLButtonElement).style.background = '';
      }}
    >
      {children ?? label}
    </button>
  );
}

/* ─────────────────────────────────────────
   Main Login component
───────────────────────────────────────── */
export const Login: React.FC = () => {
  const { login, isDevMode } = useAuth();
  const { t } = useLanguage();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  /* Auto-submit when 4 digits are entered */
  useEffect(() => {
    if (!isRecoveryMode && pin.length === 4) {
      void handleLogin();
    }
  }, [pin]);

  /* Keyboard support for numpad */
  useEffect(() => {
    if (isRecoveryMode || isDevMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') pushDigit(e.key);
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isRecoveryMode, isDevMode, pin]);

  const pushDigit = useCallback(
    (d: string) => {
      if (pin.length < 4) setPin((p) => p + d);
    },
    [pin]
  );

  const handleLogin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isDevMode && !isRecoveryMode && pin.length < 4) return;
    if (isRecoveryMode && !pin.trim()) return;
    if (isSubmitting) return;

    setIsSubmitting(true);
    setError('');

    try {
      const success = await login(pin.trim());
      if (!success) {
        const msg = isRecoveryMode ? t('auth.recovery_error') : t('auth.error');
        setError(msg);
        setPin('');
        setShakeKey((k) => k + 1);
      }
    } catch {
      setError('System Error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleRecovery = () => {
    setIsRecoveryMode((m) => !m);
    setPin('');
    setError('');
  };

  /* ── layout constants ── */
  const cardMaxW = 400;

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-canvas)',
        padding: '24px 16px',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Ambient glow */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: '-20%',
          left: '50%',
          transform: 'translateX(-50%)',
          width: 600,
          height: 400,
          borderRadius: '50%',
          background: 'radial-gradient(ellipse, var(--iris-soft) 0%, transparent 70%)',
          pointerEvents: 'none',
          filter: 'blur(60px)',
          opacity: 0.7,
        }}
      />

      <div
        style={{
          width: '100%',
          maxWidth: cardMaxW,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-hair)',
          borderRadius: 'var(--radius-xl)',
          boxShadow: 'var(--shadow-xl)',
          overflow: 'hidden',
          position: 'relative',
          zIndex: 1,
        }}
      >
        {/* ── Header ── */}
        <div
          style={{
            padding: '32px 32px 28px',
            borderBottom: '1px solid var(--border-hair)',
            background: 'var(--bg-sunken)',
            textAlign: 'center',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Grid decoration */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage:
                "url(\"data:image/svg+xml,%3Csvg width='32' height='32' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M32 0H0v32' fill='none' stroke='rgba(91,107,255,0.07)' stroke-width='1'/%3E%3C/svg%3E\")",
              backgroundSize: '32px 32px',
              pointerEvents: 'none',
            }}
          />

          {isDevMode && (
            <div
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                background: 'var(--amber)',
                color: '#1a1200',
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 'var(--radius-pill)',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}
            >
              Dev Mode
            </div>
          )}

          {/* Logo */}
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 'var(--radius-lg)',
              background: 'var(--iris-soft)',
              border: '1px solid var(--border-hair)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
              position: 'relative',
              zIndex: 1,
            }}
          >
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 24,
                fontWeight: 700,
                color: 'var(--iris)',
                letterSpacing: '-0.02em',
              }}
            >
              G
            </span>
          </div>

          <h1
            style={{
              fontSize: 20,
              fontWeight: 700,
              color: 'var(--text-1)',
              letterSpacing: '-0.012em',
              marginBottom: 4,
              position: 'relative',
              zIndex: 1,
            }}
          >
            Global Accounting System
          </h1>
          <p
            style={{
              fontSize: 13,
              color: 'var(--text-3)',
              position: 'relative',
              zIndex: 1,
            }}
          >
            {t('auth.welcome')}
          </p>
        </div>

        {/* ── Body ── */}
        <div style={{ padding: '28px 32px 32px' }}>
          <form onSubmit={handleLogin}>
            {/* Error message */}
            {error && (
              <div
                key={shakeKey}
                className="animate-shake"
                style={{
                  marginBottom: 20,
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--coral-soft)',
                  border: '1px solid var(--coral)',
                  color: 'var(--coral)',
                  fontSize: 13,
                  textAlign: 'center',
                  fontWeight: 500,
                }}
                role="alert"
              >
                {error}
              </div>
            )}

            {isDevMode ? (
              /* ── Dev Mode ── */
              <div>
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--iris-soft)',
                    border: '1px solid var(--iris)',
                    marginBottom: 20,
                    textAlign: 'center',
                  }}
                >
                  <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--iris)', marginBottom: 4 }}>
                    {t('auth.dev_mode')}
                  </p>
                  <p style={{ fontSize: 12, color: 'var(--iris)' }}>
                    {t('auth.dev_desc')}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{
                    width: '100%',
                    height: 48,
                    borderRadius: 'var(--radius-lg)',
                    background: 'var(--mint)',
                    border: 'none',
                    color: 'white',
                    fontSize: 15,
                    fontWeight: 600,
                    cursor: isSubmitting ? 'wait' : 'pointer',
                    opacity: isSubmitting ? 0.7 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    boxShadow: '0 8px 20px -8px var(--mint)',
                    transition: 'opacity var(--dur-fast)',
                  }}
                >
                  <Icon name="arrowRight" className="w-4 h-4" />
                  {t('auth.quick_login')}
                </button>
              </div>
            ) : isRecoveryMode ? (
              /* ── Recovery Mode ── */
              <div>
                <label
                  htmlFor="recovery-token"
                  style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text-2)', marginBottom: 8 }}
                >
                  {t('auth.enter_token')}
                </label>
                <input
                  id="recovery-token"
                  type="text"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  autoFocus
                  placeholder="admin-recovery"
                  style={{
                    width: '100%',
                    height: 44,
                    padding: '0 14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-sunken)',
                    border: '1px solid var(--border-hair)',
                    color: 'var(--text-1)',
                    fontSize: 15,
                    marginBottom: 16,
                    outline: 'none',
                    transition: 'border-color var(--dur-fast), box-shadow var(--dur-fast)',
                  }}
                  onFocus={(e) => {
                    e.target.style.borderColor = 'var(--iris)';
                    e.target.style.boxShadow = '0 0 0 3px var(--iris-soft)';
                  }}
                  onBlur={(e) => {
                    e.target.style.borderColor = '';
                    e.target.style.boxShadow = '';
                  }}
                />
                <button
                  type="submit"
                  disabled={!pin.trim() || isSubmitting}
                  style={{
                    width: '100%',
                    height: 48,
                    borderRadius: 'var(--radius-lg)',
                    background: 'var(--iris)',
                    border: 'none',
                    color: 'white',
                    fontSize: 15,
                    fontWeight: 600,
                    cursor: !pin.trim() || isSubmitting ? 'not-allowed' : 'pointer',
                    opacity: !pin.trim() || isSubmitting ? 0.5 : 1,
                    marginBottom: 12,
                    boxShadow: '0 8px 20px -8px var(--iris)',
                    transition: 'opacity var(--dur-fast)',
                  }}
                >
                  {t('auth.login')}
                </button>
                <button
                  type="button"
                  onClick={toggleRecovery}
                  style={{
                    width: '100%',
                    padding: '10px 0',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-3)',
                    fontSize: 13,
                    cursor: 'pointer',
                    transition: 'color var(--dur-fast)',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-1)')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-3)')}
                >
                  ← {t('auth.back_to_pin')}
                </button>
              </div>
            ) : (
              /* ── Standard PIN ── */
              <>
                {/* PIN dots */}
                <div style={{ marginBottom: 28 }}>
                  <PinDots length={4} filled={pin.length} />
                </div>

                {/* Numpad */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 10,
                    marginBottom: 20,
                  }}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                    <NumKey
                      key={n}
                      label={String(n)}
                      onClick={() => pushDigit(String(n))}
                      disabled={pin.length >= 4 || isSubmitting}
                    />
                  ))}

                  {/* spacer */}
                  <div />

                  <NumKey
                    label="0"
                    onClick={() => pushDigit('0')}
                    disabled={pin.length >= 4 || isSubmitting}
                  />

                  {/* Backspace */}
                  <NumKey
                    label="Delete"
                    onClick={() => setPin((p) => p.slice(0, -1))}
                    disabled={pin.length === 0 || isSubmitting}
                  >
                    <svg
                      width={20}
                      height={20}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="var(--text-2)"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M21 12H9" />
                      <path d="M9 12l4-4M9 12l4 4" />
                      <path d="M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0" />
                    </svg>
                  </NumKey>
                </div>

                {/* Submitting indicator */}
                {isSubmitting && (
                  <div
                    style={{
                      textAlign: 'center',
                      marginBottom: 12,
                      color: 'var(--text-3)',
                      fontSize: 13,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-block',
                        width: 14,
                        height: 14,
                        borderRadius: '50%',
                        border: '2px solid var(--border-hair)',
                        borderTopColor: 'var(--iris)',
                        animation: 'spin 0.7s linear infinite',
                        verticalAlign: 'middle',
                        marginRight: 6,
                      }}
                    />
                    Verifying…
                  </div>
                )}

                {/* Recovery link */}
                <div style={{ textAlign: 'center', marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={toggleRecovery}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-3)',
                      fontSize: 12,
                      cursor: 'pointer',
                      transition: 'color var(--dur-fast)',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--iris)')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-3)')}
                  >
                    {t('auth.recovery')}
                  </button>
                  <p
                    style={{
                      marginTop: 6,
                      fontSize: 11,
                      color: 'var(--text-3)',
                      fontFamily: 'var(--font-mono)',
                      letterSpacing: '0.04em',
                    }}
                  >
                    Default PIN: 0000
                  </p>
                </div>
              </>
            )}
          </form>
        </div>

        {/* ── Footer ── */}
        <div
          style={{
            padding: '12px 32px',
            borderTop: '1px solid var(--border-hair)',
            background: 'var(--bg-sunken)',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10,
              letterSpacing: '0.1em',
              color: 'var(--text-3)',
              textTransform: 'uppercase',
            }}
          >
            GAS v2.0 · ENTERPRISE
          </span>
        </div>
      </div>

      {/* Spinner keyframe (inline, no external dep) */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
};
