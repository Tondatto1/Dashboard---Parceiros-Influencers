import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';

interface LoginViewProps {
  needsSetup: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onClearError?: () => void;
  onRetrySession?: () => void;
  onLogin: (params: {
    email: string;
    passcode: string;
    remember: boolean;
  }) => Promise<void> | void;
  onSetup: (params: {
    email: string;
    passcode: string;
    remember: boolean;
  }) => Promise<void> | void;
}

export function LoginView({
  needsSetup,
  isSubmitting,
  errorMessage,
  onClearError,
  onRetrySession,
  onLogin,
  onSetup,
}: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPasscode, setShowPasscode] = useState(false);
  const [showConfirmPasscode, setShowConfirmPasscode] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setValidationError('Informe um endereço de e-mail válido.');
      return;
    }

    if (!passcode) {
      setValidationError('Informe a senha de acesso.');
      return;
    }

    if (needsSetup) {
      if (passcode.trim().length < 8) {
        setValidationError('A senha deve ter pelo menos 8 caracteres.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setValidationError('As senhas digitadas não coincidem.');
        return;
      }
      void onSetup({
        email: trimmedEmail,
        passcode,
        remember,
      });
      return;
    }

    void onLogin({
      email: trimmedEmail,
      passcode,
      remember,
    });
  };

  const activeError = validationError || errorMessage;

  return (
    <div className="min-h-screen flex flex-col justify-center bg-[#FCFCFE] px-4 py-10 text-[#181B38]">
      <motion.main
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="mx-auto w-full max-w-[420px] space-y-6"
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
          className="rounded-xl border border-slate-200/80 bg-white p-6 sm:p-7 shadow-[0_1px_3px_rgba(36,40,87,0.04)] space-y-5"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#242857]/[0.06] text-[#242857]">
              {needsSetup ? (
                <ShieldCheck className="h-4.5 w-4.5 text-[#74B42A]" aria-hidden="true" />
              ) : (
                <Lock className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <h1 id="login-heading" className="text-base font-medium text-[#242857]">
                {needsSetup ? 'Definir senha de acesso' : 'Entrar no painel'}
              </h1>
              <p className="text-xs leading-relaxed text-slate-500">
                {needsSetup
                  ? 'Primeiro acesso: defina a senha do painel para proteger seus indicadores e agendamentos.'
                  : 'Informe sua senha de acesso para visualizar os resultados comerciais e gerenciar agendamentos.'}
              </p>
            </div>
          </div>

          {activeError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-700"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{activeError}</span>
              </div>
              {onRetrySession && !validationError && (
                <button
                  type="button"
                  onClick={onRetrySession}
                  className="shrink-0 font-medium underline underline-offset-2 hover:text-red-900"
                >
                  Tentar novamente
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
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
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (validationError) setValidationError(null);
                  if (errorMessage) onClearError?.();
                }}
                placeholder="comercial@agrovendedor.com.br"
                disabled={isSubmitting}
                className="h-10 w-full rounded-lg border border-slate-200 bg-[#FCFCFE] px-3 text-xs text-[#242857] placeholder:text-slate-400 focus:border-[#242857] focus:bg-white focus:outline-none transition-colors duration-150 disabled:opacity-60"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-passcode"
                className="block text-xs font-medium text-slate-600"
              >
                {needsSetup ? 'Nova senha de acesso' : 'Senha'}
              </label>
              <div className="relative">
                <input
                  id="login-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value);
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
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#242857] transition-colors"
                >
                  {showPasscode ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <label
                  htmlFor="login-passcode-confirm"
                  className="block text-xs font-medium text-slate-600"
                >
                  Confirmar senha
                </label>
                <div className="relative">
                  <input
                    id="login-passcode-confirm"
                    type={showConfirmPasscode ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Repita a senha definida"
                    disabled={isSubmitting}
                    required
                    className="h-10 w-full rounded-lg border border-slate-200 bg-[#FCFCFE] pl-3 pr-10 text-xs text-[#242857] placeholder:text-slate-400 focus:border-[#242857] focus:bg-white focus:outline-none transition-colors duration-150 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPasscode((prev) => !prev)}
                    aria-label={
                      showConfirmPasscode
                        ? 'Ocultar confirmação de senha'
                        : 'Mostrar confirmação de senha'
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#242857] transition-colors"
                  >
                    {showConfirmPasscode ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <label className="flex items-center gap-2.5 pt-0.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                disabled={isSubmitting}
                className="h-4 w-4 rounded border-slate-300 text-[#242857] accent-[#242857] focus:ring-[#242857]"
              />
              <span className="text-xs text-slate-600">
                Salvar este login neste navegador
              </span>
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#242857] px-4 text-xs font-medium text-[#FCFCFE] hover:bg-[#1A1D42] transition-colors duration-150 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#242857]"
            >
              <span>
                {isSubmitting
                  ? needsSetup
                    ? 'Salvando acesso...'
                    : 'Entrando...'
                  : needsSetup
                    ? 'Salvar senha e entrar'
                    : 'Entrar no painel'}
              </span>
              {!isSubmitting && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          </form>

          <p className="border-t border-slate-100 pt-3.5 text-[11px] leading-relaxed text-slate-400">
            {needsSetup
              ? 'Defina sua senha de acesso inicial para proteger os dados comerciais da Agrovendedor.'
              : 'Acesso restrito ao painel comercial da Agrovendedor.'}
          </p>
        </section>
      </motion.main>
    </div>
  );
}
