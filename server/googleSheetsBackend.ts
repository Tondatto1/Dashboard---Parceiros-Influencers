import type {
  MeetingStatus,
  SpreadsheetSyncResult,
} from '../src/types/commercial.ts';
import {
  parseAgendamentosRows,
  parsePainelRows,
} from '../src/services/googleSheetsParser.ts';

export type BackendSheetsErrorCode =
  | 'NOT_CONFIGURED'
  | 'AUTH_ERROR'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMIT'
  | 'SERVER_ERROR'
  | 'SCHEMA'
  | 'ROW_NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'NETWORK'
  | 'UNKNOWN';

export class BackendSheetsError extends Error {
  readonly code: BackendSheetsErrorCode;
  readonly httpStatus: number;
  readonly missingVars?: string[];
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;

  constructor(
    code: BackendSheetsErrorCode,
    httpStatus: number,
    message: string,
    missingVars?: string[],
    options?: { retryable?: boolean; retryAfterSeconds?: number },
  ) {
    super(message);
    this.name = 'BackendSheetsError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.missingVars = missingVars;
    this.retryable =
      options?.retryable ??
      (code === 'RATE_LIMIT' || code === 'SERVER_ERROR' || code === 'NETWORK');
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

export interface AppsScriptConfig {
  mode: 'apps_script';
  webAppUrl: string;
  token: string;
}

export type ResolvedBackendConfig =
  | { configured: true; config: AppsScriptConfig }
  | { configured: false; missing: string[]; message: string };

const ALLOWED_APPS_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

export function validateAppsScriptUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_APPS_SCRIPT_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface AppsScriptOverrideConfig {
  webAppUrl?: string | null;
  token?: string | null;
}

export function resolveBackendSheetsConfig(
  env: Record<string, string | undefined>,
  override?: AppsScriptOverrideConfig,
): ResolvedBackendConfig {
  const overrideUrl =
    typeof override?.webAppUrl === 'string' ? override.webAppUrl.trim() : '';
  const rawAppsScriptUrl = overrideUrl || (env.APPS_SCRIPT_WEBAPP_URL ?? '').trim();

  if (!rawAppsScriptUrl) {
    return {
      configured: false,
      missing: ['webAppUrl'],
      message:
        'Conecte a URL do Web App do Google Apps Script dentro do painel para carregar os dados da planilha.',
    };
  }

  const validUrl = validateAppsScriptUrl(rawAppsScriptUrl);
  if (!validUrl) {
    return {
      configured: false,
      missing: ['webAppUrl'],
      message:
        'A URL do Apps Script precisa ser um endereço HTTPS válido de script.google.com.',
    };
  }

  const overrideToken =
    typeof override?.token === 'string' ? override.token.trim() : '';
  const envToken = (env.APPS_SCRIPT_TOKEN ?? '').trim();

  return {
    configured: true,
    config: {
      mode: 'apps_script',
      webAppUrl: validUrl,
      token: overrideUrl ? overrideToken : overrideToken || envToken,
    },
  };
}

interface AppsScriptPayload {
  ok?: boolean;
  code?: string;
  error?: string;
  spreadsheetId?: string;
  spreadsheetTitle?: string;
  painelTabName?: string;
  agendamentosTabName?: string;
  painelValues?: unknown[][];
  agendamentosValues?: unknown[][];
}

const READ_CACHE_TTL_MS = 8_000;
const STALE_CACHE_TTL_MS = 120_000;
const DEFAULT_APPS_SCRIPT_TIMEOUT_MS = 28_000;

let cachedReadSnapshot: {
  cacheKey: string;
  fetchedAtMs: number;
  snapshot: SpreadsheetSyncResult;
} | null = null;

let inFlightRead: {
  cacheKey: string;
  promise: Promise<SpreadsheetSyncResult>;
} | null = null;

export function clearBackendSheetsCache(): void {
  cachedReadSnapshot = null;
  inFlightRead = null;
}

function mapAppsScriptPayloadError(data: AppsScriptPayload): BackendSheetsError {
  const message = data.error || 'Erro retornado pelo Apps Script da planilha.';
  switch (data.code) {
    case 'ROW_NOT_FOUND':
      return new BackendSheetsError('ROW_NOT_FOUND', 404, message);
    case 'VALIDATION_ERROR':
      return new BackendSheetsError('VALIDATION_ERROR', 400, message);
    case 'SCHEMA':
      return new BackendSheetsError('SCHEMA', 422, message);
    case 'SERVER_ERROR':
      return new BackendSheetsError('SERVER_ERROR', 502, message, undefined, {
        retryable: true,
      });
    case 'FORBIDDEN':
      return new BackendSheetsError('FORBIDDEN', 403, message);
    default:
      return new BackendSheetsError('FORBIDDEN', 403, message);
  }
}

async function callAppsScript(
  config: AppsScriptConfig,
  body: Record<string, unknown>,
  timeoutMs = DEFAULT_APPS_SCRIPT_TIMEOUT_MS,
): Promise<SpreadsheetSyncResult> {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  let res: Response;
  try {
    // Envia sempre via POST JSON para evitar exposição do APPS_SCRIPT_TOKEN em URLs/logs
    res = await fetch(config.webAppUrl, {
      method: 'POST',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Connection: 'close',
      },
      body: JSON.stringify({
        ...body,
        ...(config.token ? { token: config.token } : {}),
      }),
    });
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.name === 'TimeoutError');
    throw new BackendSheetsError(
      'NETWORK',
      isAbort ? 504 : 502,
      isAbort
        ? 'A planilha demorou além do esperado para responder. Tentando novamente automaticamente.'
        : 'Não foi possível conectar ao Web App do Google Apps Script.',
      undefined,
      { retryable: true },
    );
  } finally {
    clearTimeout(timeoutHandle);
  }

  const finalUrl = res.url || config.webAppUrl;
  let finalHost = '';
  try {
    finalHost = new URL(finalUrl).hostname.toLowerCase();
  } catch {
    finalHost = '';
  }

  if (finalHost === 'accounts.google.com') {
    throw new BackendSheetsError(
      'FORBIDDEN',
      403,
      'O Web App do Apps Script solicitou login do Google. Na implantação, defina "Quem pode acessar" como "Qualquer pessoa".',
    );
  }

  if (!ALLOWED_APPS_SCRIPT_HOSTS.has(finalHost)) {
    throw new BackendSheetsError(
      'FORBIDDEN',
      403,
      'Redirecionamento inesperado ao conectar ao Web App do Apps Script.',
    );
  }

  if (!res.ok) {
    if (res.status === 429) {
      throw new BackendSheetsError(
        'RATE_LIMIT',
        429,
        'Limite temporário de requisições no Apps Script atingido. Tentando novamente em instantes.',
        undefined,
        { retryable: true },
      );
    }
    if (res.status >= 500) {
      throw new BackendSheetsError(
        'SERVER_ERROR',
        502,
        'Instabilidade temporária ao consultar o Apps Script. Tentando novamente automaticamente.',
        undefined,
        { retryable: true },
      );
    }
    throw new BackendSheetsError(
      'UNKNOWN',
      502,
      `Erro ao comunicar com o Apps Script (código ${res.status}).`,
    );
  }

  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new BackendSheetsError(
      'FORBIDDEN',
      403,
      'O Apps Script retornou uma página HTML em vez de JSON. Verifique se a implantação está publicada como "App da Web" com acesso para "Qualquer pessoa".',
    );
  }

  let data: AppsScriptPayload;
  try {
    data = (await res.json()) as AppsScriptPayload;
  } catch {
    throw new BackendSheetsError(
      'SCHEMA',
      502,
      'Resposta inválida do Apps Script. Verifique se a implantação está publicada como App da Web com retorno JSON.',
    );
  }

  if (data.ok === false || data.error) {
    throw mapAppsScriptPayloadError(data);
  }

  return {
    spreadsheetId: data.spreadsheetId || 'apps-script',
    spreadsheetTitle: data.spreadsheetTitle || 'RASTREAMENTO',
    painelTabName: data.painelTabName || 'Painel',
    agendamentosTabName: data.agendamentosTabName || 'Agendamentos',
    painelRows: parsePainelRows(data.painelValues ?? []),
    appointments: parseAgendamentosRows(data.agendamentosValues ?? []),
    syncedAt: new Date(),
  };
}

export async function readSpreadsheetFromBackend(
  env: Record<string, string | undefined>,
  options?: {
    bypassCache?: boolean;
    timeoutMs?: number;
    override?: AppsScriptOverrideConfig;
  },
): Promise<SpreadsheetSyncResult> {
  const resolved = resolveBackendSheetsConfig(env, options?.override);
  if (!resolved.configured) {
    throw new BackendSheetsError(
      'NOT_CONFIGURED',
      503,
      resolved.message,
      resolved.missing,
    );
  }

  const config = resolved.config;
  const cacheKey = `${config.webAppUrl}:${config.token}`;
  const nowMs = Date.now();
  const hasMatchingCache =
    Boolean(cachedReadSnapshot) && cachedReadSnapshot?.cacheKey === cacheKey;
  const cacheAgeMs = hasMatchingCache && cachedReadSnapshot
    ? nowMs - cachedReadSnapshot.fetchedAtMs
    : Infinity;

  const readWithFastRetry = async (): Promise<SpreadsheetSyncResult> => {
    const startedAt = Date.now();
    try {
      return await callAppsScript(config, { action: 'read' }, options?.timeoutMs);
    } catch (err) {
      const elapsed = Date.now() - startedAt;
      if (
        elapsed < 5_000 &&
        err instanceof BackendSheetsError &&
        err.retryable &&
        err.httpStatus !== 504 &&
        (err.code === 'NETWORK' || err.code === 'SERVER_ERROR')
      ) {
        return callAppsScript(config, { action: 'read' }, options?.timeoutMs);
      }
      throw err;
    }
  };

  if (!options?.bypassCache && hasMatchingCache && cachedReadSnapshot) {
    if (cacheAgeMs < READ_CACHE_TTL_MS) {
      return cachedReadSnapshot.snapshot;
    }

    // Stale-while-revalidate: entrega resposta imediata e revalida em segundo plano
    if (cacheAgeMs < STALE_CACHE_TTL_MS) {
      if (!inFlightRead || inFlightRead.cacheKey !== cacheKey) {
        const bgPromise = readWithFastRetry()
          .then((snapshot) => {
            cachedReadSnapshot = {
              cacheKey,
              fetchedAtMs: Date.now(),
              snapshot,
            };
            return snapshot;
          })
          .finally(() => {
            if (inFlightRead?.promise === bgPromise) {
              inFlightRead = null;
            }
          });
        bgPromise.catch(() => {
          // próximo ciclo tentará novamente caso a atualização em segundo plano falhe
        });
        inFlightRead = { cacheKey, promise: bgPromise };
      }
      return cachedReadSnapshot.snapshot;
    }
  }

  if (inFlightRead && inFlightRead.cacheKey === cacheKey) {
    return inFlightRead.promise;
  }

  const fetchPromise = readWithFastRetry()
    .then((snapshot) => {
      cachedReadSnapshot = {
        cacheKey,
        fetchedAtMs: Date.now(),
        snapshot,
      };
      return snapshot;
    })
    .finally(() => {
      if (inFlightRead?.promise === fetchPromise) {
        inFlightRead = null;
      }
    });

  inFlightRead = { cacheKey, promise: fetchPromise };
  return fetchPromise;
}

const VALID_STATUSES: readonly MeetingStatus[] = [
  'Agendada',
  'Realizada',
  'Cancelada',
  'Não compareceu',
];

export function isValidMeetingStatus(val: unknown): val is MeetingStatus {
  return (
    typeof val === 'string' &&
    VALID_STATUSES.includes(val as MeetingStatus)
  );
}

export async function updateAppointmentOnBackend(
  env: Record<string, string | undefined>,
  eventId: string,
  status: MeetingStatus,
  sale: boolean,
  override?: AppsScriptOverrideConfig,
): Promise<SpreadsheetSyncResult> {
  const resolved = resolveBackendSheetsConfig(env, override);
  if (!resolved.configured) {
    throw new BackendSheetsError(
      'NOT_CONFIGURED',
      503,
      resolved.message,
      resolved.missing,
    );
  }

  const cleanEventId = eventId.trim();
  if (!cleanEventId || cleanEventId.length > 256) {
    throw new BackendSheetsError(
      'VALIDATION_ERROR',
      400,
      'ID do evento inválido.',
    );
  }

  const config = resolved.config;
  const cacheKey = `${config.webAppUrl}:${config.token}`;
  const finalSale = status === 'Realizada' ? Boolean(sale) : false;

  clearBackendSheetsCache();

  const snapshot = await callAppsScript(config, {
    action: 'updateStatusSale',
    eventId: cleanEventId,
    status,
    sale: finalSale ? 'Sim' : 'Não',
  });

  cachedReadSnapshot = {
    cacheKey,
    fetchedAtMs: Date.now(),
    snapshot,
  };

  return snapshot;
}
