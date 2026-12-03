import {
  createHmac,
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

export const SESSION_COOKIE_NAME = 'agro_session';
export const REMEMBER_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 dias
export const SESSION_DEFAULT_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
export const MIN_PASSCODE_LENGTH = 8;

export interface DashboardSessionPayload {
  sid: string;
  email: string | null;
  remember: boolean;
  iat: number;
  exp: number;
}

export interface AuthGateStore {
  claimedPasscodeHash: string | null;
  claimedEmail: string | null;
  revokedSessionIds: Set<string>;
  failedAttempts: Map<string, number[]>;
}

export function createAuthGateStore(): AuthGateStore {
  return {
    claimedPasscodeHash: null,
    claimedEmail: null,
    revokedSessionIds: new Set<string>(),
    failedAttempts: new Map<string, number[]>(),
  };
}

export function getEnvPasscode(
  env: Record<string, string | undefined>,
): string | null {
  const raw = (env.DASHBOARD_ACCESS_PASSCODE ?? '').trim();
  return raw.length > 0 ? raw : null;
}

export function getEnvAllowedEmail(
  env: Record<string, string | undefined>,
): string | null {
  const raw = (env.DASHBOARD_ACCESS_EMAIL ?? '').trim().toLowerCase();
  return raw.length > 0 ? raw : null;
}

export function resolveAuthGateStatus(
  env: Record<string, string | undefined>,
  store: AuthGateStore,
): { needsSetup: boolean; hasEnvPasscode: boolean } {
  const hasEnvPasscode = Boolean(getEnvPasscode(env));
  const needsSetup = !hasEnvPasscode && !store.claimedPasscodeHash;
  return { needsSetup, hasEnvPasscode };
}

export function hashPasscode(passcode: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(passcode, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  try {
    const derived = scryptSync(passcode, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) {
      return false;
    }
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyConstantTimeStrings(a: string, b: string): boolean {
  const digestA = createHash('sha256').update(a, 'utf8').digest();
  const digestB = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(digestA, digestB);
}

export function normalizeEmailInput(email?: unknown): string | null {
  if (typeof email !== 'string') return null;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function claimInitialPasscode(
  env: Record<string, string | undefined>,
  store: AuthGateStore,
  passcode: string,
  emailInput?: unknown,
): { ok: true; email: string | null } | { ok: false; status: number; message: string } {
  const status = resolveAuthGateStatus(env, store);
  if (!status.needsSetup) {
    return {
      ok: false,
      status: 409,
      message: 'A senha de acesso já foi configurada no servidor.',
    };
  }

  if (typeof passcode !== 'string' || passcode.trim().length < MIN_PASSCODE_LENGTH) {
    return {
      ok: false,
      status: 400,
      message: `A senha deve ter pelo menos ${MIN_PASSCODE_LENGTH} caracteres.`,
    };
  }

  let normalizedEmail: string | null = null;
  if (typeof emailInput === 'string' && emailInput.trim().length > 0) {
    normalizedEmail = normalizeEmailInput(emailInput);
    if (!normalizedEmail) {
      return {
        ok: false,
        status: 400,
        message: 'Informe um endereço de e-mail válido.',
      };
    }
  }

  store.claimedPasscodeHash = hashPasscode(passcode);
  store.claimedEmail = normalizedEmail;
  return { ok: true, email: normalizedEmail };
}

export function verifyLoginAttempt(
  env: Record<string, string | undefined>,
  store: AuthGateStore,
  passcode: unknown,
  emailInput?: unknown,
): { ok: true; email: string | null } | { ok: false; status: number; message: string } {
  const gateStatus = resolveAuthGateStatus(env, store);
  if (gateStatus.needsSetup) {
    return {
      ok: false,
      status: 409,
      message: 'Defina a senha de acesso inicial antes de entrar no painel.',
    };
  }

  if (typeof passcode !== 'string' || passcode.length === 0 || passcode.length > 256) {
    return {
      ok: false,
      status: 400,
      message: 'Informe a senha de acesso.',
    };
  }

  let normalizedEmail: string | null = null;
  if (typeof emailInput === 'string' && emailInput.trim().length > 0) {
    normalizedEmail = normalizeEmailInput(emailInput);
    if (!normalizedEmail) {
      return {
        ok: false,
        status: 400,
        message: 'Informe um endereço de e-mail válido.',
      };
    }
  }

  const envPasscode = getEnvPasscode(env);
  const allowedEmail = getEnvAllowedEmail(env);
  const expectedEmail = allowedEmail ?? (!envPasscode ? store.claimedEmail : null);
  if (
    expectedEmail &&
    (!normalizedEmail || !verifyConstantTimeStrings(normalizedEmail, expectedEmail))
  ) {
    return {
      ok: false,
      status: 401,
      message: 'E-mail ou senha incorretos.',
    };
  }

  const passwordValid = envPasscode
    ? verifyConstantTimeStrings(passcode, envPasscode)
    : store.claimedPasscodeHash
      ? verifyPasscodeHash(passcode, store.claimedPasscodeHash)
      : false;

  if (!passwordValid) {
    return {
      ok: false,
      status: 401,
      message: 'E-mail ou senha incorretos.',
    };
  }

  return {
    ok: true,
    email: normalizedEmail ?? store.claimedEmail ?? allowedEmail,
  };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(`${padded}${'='.repeat(padLen)}`, 'base64').toString('utf8');
}

export function createSessionSigningKey(
  env: Record<string, string | undefined>,
): string {
  const configured = (env.SESSION_SECRET ?? '').trim();
  return configured.length >= 16 ? configured : randomBytes(32).toString('hex');
}

export function signSessionToken(
  params: {
    email: string | null;
    remember: boolean;
    nowMs?: number;
  },
  signingKey: string,
): { token: string; payload: DashboardSessionPayload } {
  const nowMs = params.nowMs ?? Date.now();
  const ttlMs = params.remember
    ? REMEMBER_MAX_AGE_SECONDS * 1000
    : SESSION_DEFAULT_TTL_MS;

  const payload: DashboardSessionPayload = {
    sid: randomUUID(),
    email: params.email,
    remember: params.remember,
    iat: nowMs,
    exp: nowMs + ttlMs,
  };

  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = base64UrlEncode(
    createHmac('sha256', signingKey).update(encoded).digest(),
  );

  return {
    token: `${encoded}.${sig}`,
    payload,
  };
}

export function verifySessionToken(
  token: string | null | undefined,
  signingKey: string,
  store: AuthGateStore,
  nowMs = Date.now(),
): DashboardSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = base64UrlEncode(
    createHmac('sha256', signingKey).update(encoded).digest(),
  );

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as Partial<DashboardSessionPayload>;
    if (
      typeof parsed.sid !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.remember !== 'boolean'
    ) {
      return null;
    }
    if (parsed.exp <= nowMs) {
      return null;
    }
    if (store.revokedSessionIds.has(parsed.sid)) {
      return null;
    }
    return {
      sid: parsed.sid,
      email: typeof parsed.email === 'string' ? parsed.email : null,
      remember: parsed.remember,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(
  cookieHeader: string | undefined,
): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(value);
      } catch {
        result[key] = value;
      }
    }
  }
  return result;
}

export function buildSessionCookieHeader(
  token: string,
  remember: boolean,
): string {
  const attributes = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
  ];
  if (remember) {
    attributes.push(`Max-Age=${REMEMBER_MAX_AGE_SECONDS}`);
  }
  return attributes.join('; ');
}

export function buildClearSessionCookieHeader(): string {
  return [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
    'Max-Age=0',
  ].join('; ');
}

export function extractRequestSessionToken(headers: {
  cookie?: string;
  authorization?: string;
}): string | null {
  const cookies = parseCookieHeader(headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  const authHeader = headers.authorization;
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    return token || null;
  }
  return null;
}

function isLoopbackHost(host: string): boolean {
  const bare = host.split(':')[0]?.toLowerCase() ?? '';
  return bare === 'localhost' || bare === '127.0.0.1' || bare === '[::1]';
}

function isCloudRunPreviewHost(host: string): boolean {
  const bare = host.split(':')[0]?.toLowerCase() ?? '';
  return bare.endsWith('.run.app') && bare.length > '.run.app'.length;
}

export function verifySameOriginMutation(headers: {
  origin?: string;
  host?: string;
  xForwardedHost?: string;
  xRequestedWith?: string;
  appUrl?: string;
}): boolean {
  const expectedHostRaw = (headers.xForwardedHost || headers.host || '')
    .split(',')[0]
    ?.trim()
    .toLowerCase();

  let appUrlHost = '';
  if (headers.appUrl) {
    try {
      appUrlHost = new URL(headers.appUrl).host.toLowerCase();
    } catch {
      appUrlHost = '';
    }
  }

  const hasCustomHeader =
    (headers.xRequestedWith ?? '').toLowerCase() === 'xmlhttprequest';

  let originMatchesTrustedHost = false;
  if (headers.origin) {
    try {
      const parsedOrigin = new URL(headers.origin);
      const originHost = parsedOrigin.host.toLowerCase();
      const isDirectMatch = Boolean(expectedHostRaw && originHost === expectedHostRaw);
      const isAppUrlMatch = Boolean(appUrlHost && originHost === appUrlHost);
      const isProxiedPreviewMatch =
        hasCustomHeader &&
        parsedOrigin.protocol === 'https:' &&
        Boolean(expectedHostRaw && isLoopbackHost(expectedHostRaw)) &&
        isCloudRunPreviewHost(originHost);

      if (!isDirectMatch && !isAppUrlMatch && !isProxiedPreviewMatch) {
        return false;
      }
      originMatchesTrustedHost = true;
    } catch {
      return false;
    }
  }

  return originMatchesTrustedHost || hasCustomHeader;
}

const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 8;
const MAX_REVOKED_SESSIONS = 10_000;

export function revokeSessionId(store: AuthGateStore, sid: string): void {
  if (store.revokedSessionIds.size >= MAX_REVOKED_SESSIONS) {
    const oldest = store.revokedSessionIds.values().next().value;
    if (oldest) {
      store.revokedSessionIds.delete(oldest);
    }
  }
  store.revokedSessionIds.add(sid);
}

export function isRateLimited(
  store: AuthGateStore,
  clientKey: string,
  nowMs = Date.now(),
): boolean {
  const attempts = store.failedAttempts.get(clientKey) ?? [];
  const recent = attempts.filter((ts) => nowMs - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length === 0) {
    store.failedAttempts.delete(clientKey);
  } else if (recent.length !== attempts.length) {
    store.failedAttempts.set(clientKey, recent);
  }
  return recent.length >= RATE_LIMIT_MAX_ATTEMPTS;
}

export function recordFailedAttempt(
  store: AuthGateStore,
  clientKey: string,
  nowMs = Date.now(),
): void {
  const attempts = store.failedAttempts.get(clientKey) ?? [];
  const recent = attempts.filter((ts) => nowMs - ts < RATE_LIMIT_WINDOW_MS);
  recent.push(nowMs);
  store.failedAttempts.set(clientKey, recent);
}

export function clearFailedAttempts(
  store: AuthGateStore,
  clientKey: string,
): void {
  store.failedAttempts.delete(clientKey);
}
