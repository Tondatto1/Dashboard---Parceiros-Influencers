import type {
  AppointmentRecord,
  MeetingStatus,
  PainelSummaryRow,
  SpreadsheetSyncResult,
} from '../types/commercial';
import {
  clearInMemorySessionToken,
  getInMemorySessionToken,
} from './dashboardAuth';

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

async function handleApiResponse(res: Response): Promise<BackendSyncResponse> {
  if (res.ok) {
    const data = (await res.json()) as RawSyncResponse;
    if (data.configured === false) {
      return {
        configured: false,
        code: data.code ?? 'NOT_CONFIGURED',
        message:
          data.message ??
          'A conexão perpétua no servidor aguarda configuração em Settings → Secrets.',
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
  try {
    payload = (await res.json()) as typeof payload;
  } catch {
    // ignore JSON error
  }

  const code: ApiErrorCode =
    res.status === 401 ? 'UNAUTHORIZED' : (payload.code ?? 'UNKNOWN');

  if (code === 'UNAUTHORIZED') {
    clearInMemorySessionToken();
  }

  throw new SheetsProxyError(
    code,
    payload.message || `Falha ao comunicar com o servidor (${res.status}).`,
    {
      status: res.status,
      missingVars: Array.isArray(payload.missingVars) ? payload.missingVars : [],
      retryable: payload.retryable,
      retryAfterSeconds: payload.retryAfterSeconds,
    },
  );
}

export async function fetchBackendSheetsData(): Promise<BackendSyncResponse> {
  const headers: Record<string, string> = {};
  const token = getInMemorySessionToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch('/api/sheets/data', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers,
    });
  } catch {
    throw new SheetsProxyError(
      'NETWORK',
      'Não foi possível conectar ao servidor do dashboard. Verifique sua conexão e tente novamente.',
      { status: 0, retryable: true },
    );
  }
  return handleApiResponse(res);
}

export async function updateBackendAppointment(
  eventId: string,
  status: MeetingStatus,
  sale: boolean,
): Promise<SpreadsheetSyncResult> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  const token = getInMemorySessionToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(
      `/api/sheets/appointments/${encodeURIComponent(eventId)}`,
      {
        method: 'PATCH',
        credentials: 'include',
        headers,
        body: JSON.stringify({ status, sale }),
      },
    );
  } catch {
    throw new SheetsProxyError(
      'NETWORK',
      'Não foi possível conectar ao servidor para salvar a alteração.',
      { status: 0, retryable: true },
    );
  }

  const parsed = await handleApiResponse(res);
  if (!parsed.configured) {
    throw new SheetsProxyError(parsed.code, parsed.message, {
      status: 503,
      missingVars: parsed.missingVars,
    });
  }
  return parsed.snapshot;
}
