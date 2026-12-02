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

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'DashboardAuthError';
    this.code = code;
    this.status = status;
  }
}

// Mantém o token apenas em memória JS para suportar iframes/ambientes sem cookie,
// sem jamais gravar credenciais em localStorage ou sessionStorage.
let inMemorySessionToken: string | null = null;

export function getInMemorySessionToken(): string | null {
  return inMemorySessionToken;
}

export function clearInMemorySessionToken(): void {
  inMemorySessionToken = null;
}

async function parseAuthResponse(res: Response): Promise<DashboardSessionStatus> {
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    // ignore malformed json
  }

  if (!res.ok) {
    if (res.status === 401) {
      inMemorySessionToken = null;
    }
    const code = typeof payload.code === 'string' ? payload.code : 'AUTH_ERROR';
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : `Não foi possível autenticar (${res.status}).`;
    throw new DashboardAuthError(code, res.status, message);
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
    authenticated: Boolean(payload.authenticated),
    needsSetup: Boolean(payload.needsSetup),
    hasEnvPasscode: Boolean(payload.hasEnvPasscode),
    email: typeof payload.email === 'string' ? payload.email : null,
    remember: Boolean(payload.remember),
    ...(token ? { sessionToken: token } : {}),
  };
}

export async function fetchDashboardSession(): Promise<DashboardSessionStatus> {
  const headers: Record<string, string> = {};
  if (inMemorySessionToken) {
    headers.Authorization = `Bearer ${inMemorySessionToken}`;
  }
  const res = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers,
  });
  return parseAuthResponse(res);
}

export async function setupDashboardPasscode(params: {
  email?: string;
  passcode: string;
  remember: boolean;
}): Promise<DashboardSessionStatus> {
  const res = await fetch('/api/auth/setup', {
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
  const res = await fetch('/api/auth/login', {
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
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers,
    });
  } finally {
    inMemorySessionToken = null;
  }
}
