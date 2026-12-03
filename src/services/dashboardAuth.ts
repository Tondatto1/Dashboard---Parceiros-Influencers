export interface DashboardSessionStatus {
  authenticated: boolean;
  needsSetup: boolean;
  hasEnvPasscode: boolean;
  email: string | null;
  remember: boolean;
  sessionToken?: string;
}

export class DashboardAuthError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;

  constructor(
    code: string,
    status: number,
    message: string,
    retryable = false,
  ) {
    super(message);
    this.name = 'DashboardAuthError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

// Mantém o token apenas em memória JS para suportar iframes/ambientes sem cookie,
// sem jamais gravar credenciais em localStorage ou sessionStorage.
let inMemorySessionToken: string | null = null;

const AUTH_REQUEST_TIMEOUT_MS = 10_000;
const SESSION_RETRY_DELAYS_MS = [350, 800, 1_400];

export function getInMemorySessionToken(): string | null {
  return inMemorySessionToken;
}

export function clearInMemorySessionToken(): void {
  inMemorySessionToken = null;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = AUTH_REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutHandle = window.setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.name === 'TimeoutError');
    throw new DashboardAuthError(
      'NETWORK',
      isAbort ? 504 : 0,
      isAbort
        ? 'O servidor demorou para responder. Tente novamente.'
        : 'Não foi possível conectar ao servidor do painel.',
      true,
    );
  } finally {
    window.clearTimeout(timeoutHandle);
  }
}

async function parseAuthResponse(res: Response): Promise<DashboardSessionStatus> {
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  const isJson = contentType.includes('application/json');

  let payload: Record<string, unknown> | null = null;
  if (isJson) {
    try {
      payload = (await res.json()) as Record<string, unknown>;
    } catch {
      payload = null;
    }
  }

  if (!res.ok) {
    if (res.status === 401) {
      inMemorySessionToken = null;
    }
    const isTransientStatus = res.status >= 500 || res.status === 0;
    const code =
      payload && typeof payload.code === 'string'
        ? payload.code
        : isTransientStatus
          ? 'SERVER_STARTING'
          : 'AUTH_ERROR';
    const message =
      payload && typeof payload.message === 'string'
        ? payload.message
        : isTransientStatus
          ? 'O servidor está finalizando a inicialização. Tentando novamente em instantes...'
          : `Não foi possível autenticar (${res.status}).`;
    throw new DashboardAuthError(code, res.status, message, isTransientStatus);
  }

  if (!payload || typeof payload.authenticated !== 'boolean') {
    throw new DashboardAuthError(
      'INVALID_RESPONSE',
      res.status || 502,
      'Resposta inesperada ao verificar a sessão. Tentando novamente...',
      true,
    );
  }

  const token =
    typeof payload.sessionToken === 'string' && payload.sessionToken.trim()
      ? payload.sessionToken.trim()
      : null;

  if (payload.authenticated && token) {
    inMemorySessionToken = token;
  } else if (!payload.authenticated) {
    inMemorySessionToken = null;
  }

  return {
    authenticated: payload.authenticated,
    needsSetup: Boolean(payload.needsSetup),
    hasEnvPasscode: Boolean(payload.hasEnvPasscode),
    email: typeof payload.email === 'string' ? payload.email : null,
    remember: Boolean(payload.remember),
    ...(token ? { sessionToken: token } : {}),
  };
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export async function fetchDashboardSession(): Promise<DashboardSessionStatus> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= SESSION_RETRY_DELAYS_MS.length; attempt += 1) {
    const headers: Record<string, string> = {};
    if (inMemorySessionToken) {
      headers.Authorization = `Bearer ${inMemorySessionToken}`;
    }

    try {
      const res = await fetchWithTimeout('/api/auth/session', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers,
      });
      return await parseAuthResponse(res);
    } catch (err) {
      lastError = err;
      const canRetry =
        err instanceof DashboardAuthError
          ? err.retryable
          : true;
      if (!canRetry || attempt >= SESSION_RETRY_DELAYS_MS.length) {
        throw err;
      }
      await waitMs(SESSION_RETRY_DELAYS_MS[attempt]);
    }
  }

  throw lastError;
}

export async function setupDashboardPasscode(params: {
  email?: string;
  passcode: string;
  remember: boolean;
}): Promise<DashboardSessionStatus> {
  const res = await fetchWithTimeout('/api/auth/setup', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(params),
  });
  return parseAuthResponse(res);
}

export async function loginDashboard(params: {
  email?: string;
  passcode: string;
  remember: boolean;
}): Promise<DashboardSessionStatus> {
  const res = await fetchWithTimeout('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(params),
  });
  return parseAuthResponse(res);
}

export async function logoutDashboard(): Promise<void> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (inMemorySessionToken) {
    headers.Authorization = `Bearer ${inMemorySessionToken}`;
  }
  try {
    await fetchWithTimeout('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers,
    });
  } finally {
    inMemorySessionToken = null;
  }
}
