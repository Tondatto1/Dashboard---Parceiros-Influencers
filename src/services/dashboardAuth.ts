export interface DashboardSessionStatus {
  authenticated: boolean;
  needsSetup: boolean;
  hasEnvPasscode: boolean;
  email: string | null;
  remember: boolean;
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

async function parseAuthResponse(res: Response): Promise<DashboardSessionStatus> {
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    // ignore malformed json
  }

  if (!res.ok) {
    const code = typeof payload.code === 'string' ? payload.code : 'AUTH_ERROR';
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : `Não foi possível autenticar (${res.status}).`;
    throw new DashboardAuthError(code, res.status, message);
  }

  return {
    authenticated: Boolean(payload.authenticated),
    needsSetup: Boolean(payload.needsSetup),
    hasEnvPasscode: Boolean(payload.hasEnvPasscode),
    email: typeof payload.email === 'string' ? payload.email : null,
    remember: Boolean(payload.remember),
  };
}

export async function fetchDashboardSession(): Promise<DashboardSessionStatus> {
  const res = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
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
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
}
