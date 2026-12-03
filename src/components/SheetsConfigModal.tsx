import { useState, type FormEvent } from 'react';
import { AlertCircle, Link2, Save, X } from 'lucide-react';
import {
  isValidAppsScriptWebAppUrl,
  type PersistedSheetsIntegration,
} from '../services/firestoreStore';

interface SheetsConfigModalProps {
  currentConfig: PersistedSheetsIntegration | null;
  isSaving: boolean;
  onSave: (params: {
    webAppUrl: string;
    token: string;
    spreadsheetTitle: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function SheetsConfigModal({
  currentConfig,
  isSaving,
  onSave,
  onClose,
}: SheetsConfigModalProps) {
  const [webAppUrl, setWebAppUrl] = useState(currentConfig?.webAppUrl ?? '');
  const [token, setToken] = useState(currentConfig?.token ?? '');
  const [spreadsheetTitle, setSpreadsheetTitle] = useState(
    currentConfig?.spreadsheetTitle ?? 'RASTREAMENTO',
  );
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUrl = webAppUrl.trim();
    if (!isValidAppsScriptWebAppUrl(trimmedUrl)) {
      setError(
        'Informe a URL completa do Web App do Google Apps Script (https://script.google.com/macros/s/.../exec).',
      );
      return;
    }

    try {
      await onSave({
        webAppUrl: trimmedUrl,
        token: token.trim(),
        spreadsheetTitle: spreadsheetTitle.trim() || 'RASTREAMENTO',
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar a configuração no Firestore.',
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181B38]/35 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheets-config-title"
    >
      <div className="w-full max-w-[480px] rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#242857]/[0.06] text-[#242857]">
              <Link2 className="h-4.5 w-4.5 text-[#74B42A]" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2
                id="sheets-config-title"
                className="text-base font-medium text-[#242857]"
              >
                Conexão com a planilha
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                A URL do App Web é salva diretamente no Firebase Firestore — não precisa configurar Secrets.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Fechar configuração da planilha"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#242857] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="sheets-webapp-url"
              className="block text-xs font-medium text-slate-600"
            >
              URL do App Web (Google Apps Script)
            </label>
            <input
              id="sheets-webapp-url"
              type="url"
              value={webAppUrl}
              onChange={(e) => setWebAppUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              disabled={isSaving}
              required
              className="h-10 w-full rounded-lg border border-slate-200 bg-[#FCFCFE] px-3 text-xs text-[#242857] placeholder:text-slate-400 focus:border-[#242857] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="sheets-token"
              className="block text-xs font-medium text-slate-600"
            >
              Token do Apps Script (opcional)
            </label>
            <input
              id="sheets-token"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Deixe vazio se o seu script não exigir token"
              disabled={isSaving}
              className="h-10 w-full rounded-lg border border-slate-200 bg-[#FCFCFE] px-3 text-xs text-[#242857] placeholder:text-slate-400 focus:border-[#242857] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="sheets-title"
              className="block text-xs font-medium text-slate-600"
            >
              Nome de identificação
            </label>
            <input
              id="sheets-title"
              type="text"
              value={spreadsheetTitle}
              onChange={(e) => setSpreadsheetTitle(e.target.value)}
              placeholder="RASTREAMENTO"
              disabled={isSaving}
              maxLength={160}
              className="h-10 w-full rounded-lg border border-slate-200 bg-[#FCFCFE] px-3 text-xs text-[#242857] placeholder:text-slate-400 focus:border-[#242857] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#242857] px-4 text-xs font-medium text-[#FCFCFE] hover:bg-[#1A1D42] transition-colors disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSaving ? 'Salvando...' : 'Salvar e conectar'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
