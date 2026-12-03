import type {
  AppointmentRecord,
  MeetingStatus,
  PainelSummaryRow,
  SpreadsheetSyncResult,
} from '../types/commercial';
import { getFreshFirebaseIdToken } from './dashboardAuth';
import type { PersistedSheetsIntegration } from './firestoreStore';

export type ApiErrorCode =
  | 'NOT_CONFIGURED'
  | 'UNAUTHORIZED'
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

export class SheetsProxyError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly missingVars: string[];
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ApiErrorCode,
    message: string,
    options?: {
      status?: number;
      missingVars?: string[];
      retryable?: boolean;
      retryAfterSeconds?: number;
    },
  ) {
    super(message);
    this.name = 'SheetsProxyError';
    this.code = code;
    this.status = options?.status ?? 500;
    this.missingVars = options?.missingVars ?? [];
    this.retryable =
      options?.retryable ??
      (code === 'RATE_LIMIT' || code === 'SERVER_ERROR' || code === 'NETWORK');
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

interface RawSyncResponse {
  configured?: boolean;
  code?: ApiErrorCode;
  message?: string;
  missingVars?: string[];
  spreadsheetId?: string;
  spreadsheetTitle?: string;
  painelTabName?: string;
  agendamentosTabName?: string;
  painelRows?: PainelSummaryRow[];
  appointments?: AppointmentRecord[];
  syncedAt?: string;
}

export type BackendSyncResponse =
  | { configured: true; snapshot: SpreadsheetSyncResult }
  | {
      configured: false;
      code: ApiErrorCode;
      message: string;
      missingVars: string[];
    };

function parseSnapshot(raw: RawSyncResponse): SpreadsheetSyncResult {
  return {
    spreadsheetId: raw.spreadsheetId ?? '',
    spreadsheetTitle: raw.spreadsheetTitle ?? 'Planilha Agrovendedor',
    painelTabName: raw.painelTabName ?? 'Painel',
    agendamentosTabName: raw.agendamentosTabName ?? 'Agendamentos',
    painelRows: raw.painelRows ?? [],
    appointments: raw.appointments ?? [],
    syncedAt: raw.syncedAt ? new Date(raw.syncedAt) : new Date(),
  };
}

const SHEETS_REQUEST_TIMEOUT_MS = 35_000;

async function fetchSheetsWithTimeout(
  url: string,
  init: RequestInit,
  networkErrorMessage: string,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutHandle = window.setTimeout(() => {
    controller.abort();
  }, SHEETS_REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.name === 'TimeoutError');
    throw new SheetsProxyError(
      'NETWORK',
      isAbort
        ? 'A planilha demorou além do esperado para responder. Tentando novamente em instantes.'
        : networkErrorMessage,
      { status: isAbort ? 504 : 0, retryable: true },
    );
  } finally {
    window.clearTimeout(timeoutHandle);
  }
}

async function handleApiResponse(res: Response): Promise<BackendSyncResponse> {
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  const isJson = contentType.includes('application/json');

  if (res.ok) {
    if (!isJson) {
      throw new SheetsProxyError(
        'SERVER_ERROR',
        'Resposta inválida ao consultar a planilha. Tentando novamente...',
        { status: 502, retryable: true },
      );
    }
    const data = (await res.json()) as RawSyncResponse;
    if (data.configured === false) {
      return {
        configured: false,
        code: data.code ?? 'NOT_CONFIGURED',
        message:
          data.message ??
          'Conecte o link do Web App do Google Apps Script dentro do painel.',
        missingVars: Array.isArray(data.missingVars) ? data.missingVars : [],
      };
    }
    return {
      configured: true,
      snapshot: parseSnapshot(data),
    };
  }

  let payload: {
    code?: ApiErrorCode;
    message?: string;
    missingVars?: string[];
    retryable?: boolean;
    retryAfterSeconds?: number;
  } = {};
  if (isJson) {
    try {
      payload = (await res.json()) as typeof payload;
    } catch {
      // ignore JSON error
    }
  }

  const code: ApiErrorCode =
    res.status === 401
      ? 'UNAUTHORIZED'
      : payload.code ?? (res.status >= 500 ? 'SERVER_ERROR' : 'UNKNOWN');

  throw new SheetsProxyError(
    code,
    payload.message || `Falha ao comunicar com o servidor (${res.status}).`,
    {
      status: res.status,
      missingVars: Array.isArray(payload.missingVars) ? payload.missingVars : [],
      retryable: payload.retryable ?? res.status >= 500,
      retryAfterSeconds: payload.retryAfterSeconds,
    },
  );
}

export async function fetchBackendSheetsData(options?: {
  manual?: boolean;
  sheetsConfig?: PersistedSheetsIntegration | null;
}): Promise<BackendSyncResponse> {
  const idToken = await getFreshFirebaseIdToken();
  if (!idToken) {
    throw new SheetsProxyError(
      'UNAUTHORIZED',
      'Sua sessão do Firebase expirou. Entre novamente para continuar.',
      { status: 401, retryable: false },
    );
  }

  const res = await fetchSheetsWithTimeout(
    options?.manual ? '/api/sheets/data?refresh=1' : '/api/sheets/data',
    {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        refresh: Boolean(options?.manual),
        ...(options?.sheetsConfig?.webAppUrl
          ? {
              webAppUrl: options.sheetsConfig.webAppUrl,
              token: options.sheetsConfig.token || '',
            }
          : {}),
      }),
    },
    'Não foi possível conectar ao servidor do dashboard. Verifique sua conexão e tente novamente.',
  );
  return handleApiResponse(res);
}

export async function updateBackendAppointment(
  eventId: string,
  status: MeetingStatus,
  sale: boolean,
  sheetsConfig?: PersistedSheetsIntegration | null,
): Promise<SpreadsheetSyncResult> {
  const idToken = await getFreshFirebaseIdToken();
  if (!idToken) {
    throw new SheetsProxyError(
      'UNAUTHORIZED',
      'Sua sessão do Firebase expirou. Entre novamente para continuar.',
      { status: 401, retryable: false },
    );
  }

  const res = await fetchSheetsWithTimeout(
    `/api/sheets/appointments/${encodeURIComponent(eventId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        status,
        sale,
        ...(sheetsConfig?.webAppUrl
          ? {
              webAppUrl: sheetsConfig.webAppUrl,
              token: sheetsConfig.token || '',
            }
          : {}),
      }),
    },
    'Não foi possível conectar ao servidor para salvar a alteração.',
  );

  const parsed = await handleApiResponse(res);
  if (!parsed.configured) {
    throw new SheetsProxyError(parsed.code, parsed.message, {
      status: 503,
      missingVars: parsed.missingVars,
    });
  }
  return parsed.snapshot;
}
