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
  updateAppointmentOnBackend,
} from './server/googleSheetsBackend.ts';
import {
  loadFirebaseProjectId,
  verifyDashboardBearerRequest,
  verifySameOriginMutation,
  type VerifiedDashboardUser,
} from './server/authGate.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Evita travamentos IPv6/Happy Eyeballs do Node ao conectar em script.google.com no Linux/Cloud Run
dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamily(false);

interface AuthenticatedRequest extends express.Request {
  dashboardUser?: VerifiedDashboardUser;
}

function readSheetsOverrideFromRequest(req: express.Request): {
  webAppUrl?: string;
  token?: string;
} {
  const headerUrl = req.get('x-apps-script-url');
  const headerToken = req.get('x-apps-script-token');
  const body = (req.body ?? {}) as { webAppUrl?: unknown; token?: unknown };

  const webAppUrl =
    typeof body.webAppUrl === 'string'
      ? body.webAppUrl
      : typeof headerUrl === 'string'
        ? headerUrl
        : undefined;
  const token =
    typeof body.token === 'string'
      ? body.token
      : typeof headerToken === 'string'
        ? headerToken
        : undefined;

  return { webAppUrl, token };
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

  const enforceCsrf: express.RequestHandler = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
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

  const requireDashboardSession: express.RequestHandler = async (req, res, next) => {
    const verification = await verifyDashboardBearerRequest(req.headers.authorization, {
      env: process.env,
    });
    if (!verification.ok) {
      res.status(verification.status).json({
        code: verification.code,
        message: verification.message,
      });
      return;
    }
    (req as AuthenticatedRequest).dashboardUser = verification.user;
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      firebaseConfigured: Boolean(loadFirebaseProjectId()),
    });
  });

  app.post('/api/sheets/data', enforceCsrf, requireDashboardSession, async (req, res) => {
    try {
      const bypassCache = req.query.refresh === '1' || req.body?.refresh === true;
      const override = readSheetsOverrideFromRequest(req);
      const snapshot = await readSpreadsheetFromBackend(process.env, {
        bypassCache,
        override,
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
        const override = readSheetsOverrideFromRequest(req);
        const snapshot = await updateAppointmentOnBackend(
          process.env,
          rawEventId,
          status,
          sale,
          override,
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
