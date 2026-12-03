import 'dotenv/config';
import dns from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BackendSheetsError,
  isValidMeetingStatus,
  readSpreadsheetFromBackend,
  resolveBackendSheetsConfig,
  updateAppointmentOnBackend,
} from './server/googleSheetsBackend.ts';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  claimInitialPasscode,
  clearFailedAttempts,
  createAuthGateStore,
  createSessionSigningKey,
  extractRequestSessionToken,
  isRateLimited,
  recordFailedAttempt,
  resolveAuthGateStatus,
  revokeSessionId,
  signSessionToken,
  verifyLoginAttempt,
  verifySameOriginMutation,
  verifySessionToken,
  type DashboardSessionPayload,
} from './server/authGate.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Evita travamentos IPv6/Happy Eyeballs do Node ao conectar em script.google.com no Linux/Cloud Run
dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamily(false);

function prewarmSpreadsheetCache(): void {
  const cfg = resolveBackendSheetsConfig(process.env);
  if (cfg.configured) {
    void readSpreadsheetFromBackend(process.env).catch(() => {
      // erro será tratado normalmente quando o painel consultar /api/sheets/data
    });
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  const authStore = createAuthGateStore();
  const signingKey = createSessionSigningKey(process.env);

  const readSessionFromRequest = (
    req: express.Request,
  ): { session: DashboardSessionPayload | null; viaBearer: boolean } => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      const bearerToken = authHeader.slice(7).trim();
      const verified = verifySessionToken(bearerToken, signingKey, authStore);
      if (verified) {
        return { session: verified, viaBearer: true };
      }
    }
    const token = extractRequestSessionToken({
      cookie: req.headers.cookie,
      authorization: req.headers.authorization,
    });
    return {
      session: verifySessionToken(token, signingKey, authStore),
      viaBearer: false,
    };
  };

  const enforceCsrf: express.RequestHandler = (req, res, next) => {
    // Requisições autenticadas explicitamente via Bearer token em memória não sofrem CSRF de cookie
    const { viaBearer } = readSessionFromRequest(req);
    if (viaBearer) {
      next();
      return;
    }

    const ok = verifySameOriginMutation({
      origin: req.get('origin'),
      host: req.get('host'),
      xForwardedHost: req.get('x-forwarded-host'),
      xRequestedWith: req.get('x-requested-with'),
      appUrl: process.env.APP_URL,
    });
    if (!ok) {
      res.status(403).json({
        code: 'CSRF_FORBIDDEN',
        message: 'Requisição bloqueada por validação de origem.',
      });
      return;
    }
    next();
  };

  const requireDashboardSession: express.RequestHandler = (req, res, next) => {
    const { session } = readSessionFromRequest(req);
    if (!session) {
      res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Sessão não autenticada. Faça login para acessar o painel.',
      });
      return;
    }
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/session', (req, res) => {
    const gate = resolveAuthGateStatus(process.env, authStore);
    const { session } = readSessionFromRequest(req);
    const rawToken = session
      ? extractRequestSessionToken({
          cookie: req.headers.cookie,
          authorization: req.headers.authorization,
        })
      : null;

    res.json({
      authenticated: Boolean(session),
      needsSetup: gate.needsSetup,
      hasEnvPasscode: gate.hasEnvPasscode,
      email: session?.email ?? null,
      remember: session?.remember ?? false,
      ...(session && rawToken ? { sessionToken: rawToken } : {}),
    });
  });

  app.post('/api/auth/setup', enforceCsrf, (req, res) => {
    const clientKey = req.ip || 'unknown';
    if (isRateLimited(authStore, clientKey)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.',
      });
      return;
    }

    const { email, passcode, remember } = (req.body ?? {}) as {
      email?: unknown;
      passcode?: unknown;
      remember?: unknown;
    };

    const claim = claimInitialPasscode(
      process.env,
      authStore,
      typeof passcode === 'string' ? passcode : '',
      email,
    );

    if (!claim.ok) {
      res.status(claim.status).json({
        code: claim.status === 409 ? 'ALREADY_CONFIGURED' : 'VALIDATION_ERROR',
        message: claim.message,
      });
      return;
    }

    clearFailedAttempts(authStore, clientKey);
    const shouldRemember = remember !== false;
    const { token } = signSessionToken(
      { email: claim.email, remember: shouldRemember },
      signingKey,
    );
    res.setHeader('Set-Cookie', buildSessionCookieHeader(token, shouldRemember));
    prewarmSpreadsheetCache();
    res.json({
      authenticated: true,
      needsSetup: false,
      email: claim.email,
      remember: shouldRemember,
      sessionToken: token,
    });
  });

  app.post('/api/auth/login', enforceCsrf, (req, res) => {
    const clientKey = req.ip || 'unknown';
    if (isRateLimited(authStore, clientKey)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Muitas tentativas incorretas. Aguarde alguns minutos e tente novamente.',
      });
      return;
    }

    const { email, passcode, remember } = (req.body ?? {}) as {
      email?: unknown;
      passcode?: unknown;
      remember?: unknown;
    };

    const result = verifyLoginAttempt(process.env, authStore, passcode, email);
    if (!result.ok) {
      if (result.isCredentialFailure) {
        recordFailedAttempt(authStore, clientKey);
      }
      res.status(result.status).json({
        code:
          result.status === 409
            ? 'NEEDS_SETUP'
            : result.status === 401
              ? 'INVALID_CREDENTIALS'
              : 'LOGIN_ERROR',
        message: result.message,
      });
      return;
    }

    clearFailedAttempts(authStore, clientKey);
    const shouldRemember = remember !== false;
    const { token } = signSessionToken(
      { email: result.email, remember: shouldRemember },
      signingKey,
    );
    res.setHeader('Set-Cookie', buildSessionCookieHeader(token, shouldRemember));
    prewarmSpreadsheetCache();
    res.json({
      authenticated: true,
      needsSetup: false,
      email: result.email,
      remember: shouldRemember,
      sessionToken: token,
    });
  });

  app.post('/api/auth/logout', enforceCsrf, (req, res) => {
    const { session } = readSessionFromRequest(req);
    if (session) {
      revokeSessionId(authStore, session.sid);
    }
    res.setHeader('Set-Cookie', buildClearSessionCookieHeader());
    res.json({ authenticated: false });
  });

  app.get('/api/sheets/data', requireDashboardSession, async (req, res) => {
    try {
      const bypassCache = req.query.refresh === '1';
      const snapshot = await readSpreadsheetFromBackend(process.env, {
        bypassCache,
      });
      res.json({
        configured: true,
        ...snapshot,
      });
    } catch (err) {
      if (err instanceof BackendSheetsError) {
        if (err.code === 'NOT_CONFIGURED') {
          res.status(200).json({
            configured: false,
            code: err.code,
            message: err.message,
            missingVars: err.missingVars ?? [],
          });
          return;
        }
        res.status(err.httpStatus).json({
          configured: true,
          code: err.code,
          message: err.message,
          missingVars: err.missingVars ?? [],
          retryable: err.retryable,
          retryAfterSeconds: err.retryAfterSeconds,
        });
        return;
      }
      res.status(500).json({
        configured: true,
        code: 'UNKNOWN',
        message: 'Erro interno ao consultar o Google Sheets no backend.',
      });
    }
  });

  app.patch(
    '/api/sheets/appointments/:eventId',
    enforceCsrf,
    requireDashboardSession,
    async (req, res) => {
      const rawEventId = req.params.eventId;
      const { status, sale } = (req.body ?? {}) as {
        status?: unknown;
        sale?: unknown;
      };

      if (!isValidMeetingStatus(status) || typeof sale !== 'boolean') {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          message:
            'Dados inválidos para atualização. Informe um Status válido e Venda booleana.',
        });
        return;
      }

      try {
        const snapshot = await updateAppointmentOnBackend(
          process.env,
          rawEventId,
          status,
          sale,
        );
        res.json(snapshot);
      } catch (err) {
        if (err instanceof BackendSheetsError) {
          res.status(err.httpStatus).json({
            code: err.code,
            message: err.message,
            missingVars: err.missingVars ?? [],
            retryable: err.retryable,
            retryAfterSeconds: err.retryAfterSeconds,
          });
          return;
        }
        res.status(500).json({
          code: 'UNKNOWN',
          message: 'Erro interno ao atualizar a planilha no backend.',
        });
      }
    },
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({
      code: 'NOT_FOUND',
      message: 'Rota de API não encontrada.',
    });
  });

  if (!IS_PRODUCTION) {
    const viteReady = import('vite').then(({ createServer }) =>
      createServer({
        server: { middlewareMode: true },
        appType: 'spa',
      }),
    );

    app.use((req, res, next) => {
      void viteReady
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('*', (_req, res) => {
        res.status(503).send('Build de produção ainda não gerado (dist ausente).');
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Agrovendedor server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
