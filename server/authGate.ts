import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApp, getApps, initializeApp, type App as AdminApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

export const AUTHORIZED_DASHBOARD_EMAILS = new Set<string>([
  'cerutticonsultoria@gmail.com',
  'comercialagrovendedor@gmail.com',
]);

export interface VerifiedDashboardUser {
  uid: string;
  email: string;
  name: string | null;
  role: 'admin' | 'commercial';
}

interface FirebaseAppletConfigFile {
  projectId?: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfigFile;
    const id = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
    if (!id || id === 'remixed-project-id') {
      return null;
    }
    return id;
  } catch {
    return null;
  }
}

let cachedAdminApp: AdminApp | null = null;

export function getFirebaseAdminApp(): AdminApp | null {
  if (cachedAdminApp) return cachedAdminApp;
  const projectId = loadFirebaseProjectId();
  if (!projectId) return null;

  cachedAdminApp = getApps().length
    ? getApp()
    : initializeApp({ projectId });
  return cachedAdminApp;
}

export function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader || typeof authorizationHeader !== 'string') {
    return null;
  }
  if (!authorizationHeader.toLowerCase().startsWith('bearer ')) {
    return null;
  }
  const token = authorizationHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function getAuthorizedEmailAllowlist(
  env: Record<string, string | undefined> = process.env,
): Set<string> {
  const allowlist = new Set<string>(AUTHORIZED_DASHBOARD_EMAILS);
  const extraRaw = (env.DASHBOARD_ACCESS_EMAIL ?? '').trim().toLowerCase();
  if (extraRaw) {
    for (const part of extraRaw.split(',')) {
      const cleaned = part.trim().toLowerCase();
      if (cleaned) allowlist.add(cleaned);
    }
  }
  return allowlist;
}

export function isAuthorizedDashboardEmail(
  email: unknown,
  env: Record<string, string | undefined> = process.env,
): email is string {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getAuthorizedEmailAllowlist(env).has(normalized);
}

export type TokenVerifierFn = (idToken: string) => Promise<DecodedIdToken>;

export async function verifyDashboardBearerRequest(
  authorizationHeader: string | undefined,
  options?: {
    verifyTokenFn?: TokenVerifierFn;
    env?: Record<string, string | undefined>;
  },
): Promise<
  | { ok: true; user: VerifiedDashboardUser }
  | { ok: false; status: number; code: string; message: string }
> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Sessão não autenticada. Faça login para acessar o painel.',
    };
  }

  let verifyFn = options?.verifyTokenFn;
  if (!verifyFn) {
    const adminApp = getFirebaseAdminApp();
    if (!adminApp) {
      return {
        ok: false,
        status: 503,
        code: 'FIREBASE_NOT_READY',
        message: 'Configuração do Firebase indisponível no servidor.',
      };
    }
    const adminAuth = getAuth(adminApp);
    verifyFn = (rawToken: string) => adminAuth.verifyIdToken(rawToken);
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await verifyFn(token);
  } catch {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Sessão expirada ou inválida. Entre novamente para continuar.',
    };
  }

  const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
  if (!decoded.email_verified || !isAuthorizedDashboardEmail(email, options?.env)) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message:
        'Esta conta não possui autorização ou verificação de e-mail ativa para acessar o painel Agrovendedor.',
    };
  }

  return {
    ok: true,
    user: {
      uid: decoded.uid,
      email,
      name: typeof decoded.name === 'string' ? decoded.name : null,
      role: email === 'cerutticonsultoria@gmail.com' ? 'admin' : 'commercial',
    },
  };
}

function isLoopbackHost(host: string): boolean {
  const bare = host.split(':')[0]?.toLowerCase() ?? '';
  return (
    bare === 'localhost' ||
    bare === '127.0.0.1' ||
    bare === '0.0.0.0' ||
    bare === '[::1]'
  );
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
        isCloudRunPreviewHost(originHost) &&
        Boolean(
          (expectedHostRaw &&
            (isLoopbackHost(expectedHostRaw) || isCloudRunPreviewHost(expectedHostRaw))) ||
            (appUrlHost && isCloudRunPreviewHost(appUrlHost)),
        );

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
