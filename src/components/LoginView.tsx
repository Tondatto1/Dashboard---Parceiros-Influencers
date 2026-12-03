import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import GradientWaves from './GradientWaves';

interface LoginViewProps {
  isSubmitting: boolean;
  errorMessage: string | null;
  onClearError?: () => void;
  onGoogleLogin: (remember: boolean) => Promise<void> | void;
  onEmailLogin: (params: {
    email: string;
    password: string;
    remember: boolean;
  }) => Promise<void> | void;
}

const LOGIN_EMAIL_REGEX = /^[a-z0-9][a-z0-9._%+-]*@[a-z0-9.-]+\.[a-z]{2,}$/;

function cleanEmailInput(value: string): string {
  return value.replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '').trim().toLowerCase();
}

export function LoginView({
  isSubmitting,
  errorMessage,
  onClearError,
  onGoogleLogin,
  onEmailLogin,
}: LoginViewProps) {
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleEmailSubmit = (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedEmail = cleanEmailInput(email);
    const cleanedPassword = password.replace(/[\u200B-\u200D\uFEFF]/g, '');

    if (!trimmedEmail) {
      setValidationError('Informe o e-mail de acesso.');
      return;
    }

    if (trimmedEmail.length > 160 || !LOGIN_EMAIL_REGEX.test(trimmedEmail)) {
      setValidationError('Informe um endereço de e-mail válido.');
      return;
    }

    if (!cleanedPassword) {
      setValidationError('Informe a senha de acesso.');
      return;
    }

    void onEmailLogin({
      email: trimmedEmail,
      password: cleanedPassword,
      remember,
    });
  };

  const activeError = validationError || errorMessage;

  return (
    <div className="relative min-h-screen overflow-hidden flex flex-col justify-center bg-[#FCFCFE] px-4 py-10 text-[#181B38]">
      <div
        aria-hidden="true"
        data-testid="login-waves-bg"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <GradientWaves
          horizonColor="#242857"
          waveColor="#74B42A"
          crestColor="#DDF0C4"
          backgroundColor="#FCFCFE"
          lightMode={true}
          speed={0.35}
          amplitude={3.1}
          waveScale={0.72}
          waveRatio={0.9}
          swell={32}
          turbulence={18}
          tilt={54}
          zoom={1.05}
          height={5.0}
          fogDepth={20}
          relief={1}
          lightAngle={145}
          sheen={0.08}
          brightness={1.05}
          opacity={0.86}
          grain={0.06}
          quality="low"
          intro={true}
          mouseInteraction={true}
          parallaxStrength={0.45}
          mouseStrength={0.55}
          swellOnClick={true}
          paused={false}
          dpr={1.5}
          className="h-full w-full"
        />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(252,252,254,0.28)_0%,rgba(252,252,254,0.06)_52%,transparent_100%)]" />
      </div>

      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 mx-auto w-full max-w-[420px] space-y-6"
      >
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#242857] text-[#FCFCFE] shadow-xs">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 17L10 11L14 15L20 7"
                  stroke="#74B42A"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M15 7H20V12"
                  stroke="#74B42A"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="text-lg font-semibold tracking-tight text-[#242857]">
              Agrovendedor
            </span>
          </div>
        </div>

        <section
          aria-labelledby="login-heading"
          className="rounded-xl border border-slate-200/85 bg-white/95 backdrop-blur-md p-6 sm:p-7 shadow-[0_10px_32px_rgba(36,40,87,0.08)] space-y-5"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#242857]/[0.06] text-[#242857]">
              <ShieldCheck className="h-4.5 w-4.5 text-[#74B42A]" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 id="login-heading" className="text-base font-medium text-[#242857]">
                Entrar no painel
              </h1>
              <p className="text-xs leading-relaxed text-slate-500">
                Entre com sua conta Google autorizada para acessar os indicadores comerciais e agendamentos.
              </p>
            </div>
          </div>

          {activeError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/75 px-3.5 py-2.5 text-xs leading-relaxed text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
          )}

          <div className="space-y-3.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setValidationError(null);
                onClearError?.();
                void onGoogleLogin(remember);
              }}
              className="w-full inline-flex h-11 items-center justify-center gap-3 rounded-lg bg-[#242857] px-4 text-xs font-medium text-[#FCFCFE] hover:bg-[#1A1D42] transition-colors duration-150 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#242857]"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded bg-white">
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
              </span>
              <span>{isSubmitting ? 'Conectando...' : 'Entrar com Google'}</span>
            </button>

            <label className="flex items-center gap-2.5 pt-0.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                disabled={isSubmitting}
                className="h-4 w-4 rounded border-slate-300 text-[#242857] accent-[#242857] focus:ring-[#242857]"
              />
              <span className="text-xs text-slate-600">
                Manter conectado neste navegador
              </span>
            </label>
          </div>

          <div className="border-t border-slate-100 pt-3.5 space-y-3">
            <button
              type="button"
              onClick={() => setShowEmailForm((prev) => !prev)}
              aria-expanded={showEmailForm}
              className="w-full flex items-center justify-between rounded-lg border border-slate-200/90 bg-[#FCFCFE] px-3 py-2 text-xs font-medium text-[#242857] hover:bg-slate-50 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Ou entrar com e-mail e senha</span>
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-150 ${
                  showEmailForm ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {showEmailForm && (
              <form onSubmit={handleEmailSubmit} className="space-y-3 pt-1" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-medium text-slate-600"
                  >
                    E-mail
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete="username"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (validationError) setValidationError(null);
                      if (errorMessage) onClearError?.();
                    }}
                    placeholder="comercialagrovendedor@gmail.com"
                    disabled={isSubmitting}
                    required
                    className="h-10 w-full rounded-lg border border-slate-200 bg-[#FCFCFE] px-3 text-xs text-[#242857] placeholder:text-slate-400 focus:border-[#242857] focus:bg-white focus:outline-none transition-colors duration-150 disabled:opacity-60"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-passcode"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Senha
                  </label>
                  <div className="relative">
                    <input
                      id="login-passcode"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (validationError) setValidationError(null);
                        if (errorMessage) onClearError?.();
                      }}
                      placeholder="Digite sua senha"
                      disabled={isSubmitting}
                      required
                      className="h-10 w-full rounded-lg border border-slate-200 bg-[#FCFCFE] pl-3 pr-10 text-xs text-[#242857] placeholder:text-slate-400 focus:border-[#242857] focus:bg-white focus:outline-none transition-colors duration-150 disabled:opacity-60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#242857] transition-colors"
                    >
                      {showPassword ? (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#242857] bg-white px-4 text-xs font-medium text-[#242857] hover:bg-[#242857] hover:text-[#FCFCFE] transition-colors duration-150 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#242857]"
                >
                  <span>{isSubmitting ? 'Entrando...' : 'Entrar com e-mail'}</span>
                  {!isSubmitting && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </form>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-400">
            Contas autorizadas: comercialagrovendedor@gmail.com e cerutticonsultoria@gmail.com.
          </p>
        </section>
      </motion.main>
    </div>
  );
}
