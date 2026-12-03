import test from 'node:test';
import assert from 'node:assert/strict';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  AUTHORIZED_DASHBOARD_EMAILS,
  extractBearerToken,
  isAuthorizedDashboardEmail,
  loadFirebaseProjectId,
  verifyDashboardBearerRequest,
  verifySameOriginMutation,
} from './authGate.ts';

function fakeToken(overrides: Partial<DecodedIdToken>): DecodedIdToken {
  return {
    aud: 'gen-lang-client-0063706261',
    auth_time: 1_700_000_000,
    exp: 1_900_000_000,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
    iat: 1_700_000_000,
    iss: 'https://securetoken.google.com/gen-lang-client-0063706261',
    sub: 'uid-123',
    uid: 'uid-123',
    ...overrides,
  };
}

test('loadFirebaseProjectId loads configured projectId from firebase-applet-config.json', () => {
  const id = loadFirebaseProjectId();
  assert.equal(id, 'gen-lang-client-0063706261');
});

test('extractBearerToken extracts Bearer token case-insensitively and rejects malformed values', () => {
  assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(extractBearerToken('bearer   xyz.123 '), 'xyz.123');
  assert.equal(extractBearerToken('Bearer '), null);
  assert.equal(extractBearerToken('Basic abc'), null);
  assert.equal(extractBearerToken(undefined), null);
});

test('isAuthorizedDashboardEmail enforces allowlist and supports env override', () => {
  assert.equal(AUTHORIZED_DASHBOARD_EMAILS.has('cerutticonsultoria@gmail.com'), true);
  assert.equal(AUTHORIZED_DASHBOARD_EMAILS.has('comercialagrovendedor@gmail.com'), true);

  assert.equal(isAuthorizedDashboardEmail('ComercialAgrovendedor@gmail.com'), true);
  assert.equal(isAuthorizedDashboardEmail('CERUTTICONSULTORIA@GMAIL.COM'), true);
  assert.equal(isAuthorizedDashboardEmail('intruso@exemplo.com'), false);
  assert.equal(isAuthorizedDashboardEmail(null), false);

  assert.equal(
    isAuthorizedDashboardEmail('extra@agrovendedor.com.br', {
      DASHBOARD_ACCESS_EMAIL: 'extra@agrovendedor.com.br',
    }),
    true,
  );
});

test('verifyDashboardBearerRequest rejects missing and invalid Firebase tokens with 401', async () => {
  const missing = await verifyDashboardBearerRequest(undefined);
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.status, 401);
    assert.equal(missing.code, 'UNAUTHORIZED');
  }

  const invalid = await verifyDashboardBearerRequest('Bearer forged-token', {
    verifyTokenFn: async () => {
      throw new Error('Firebase ID token has invalid signature.');
    },
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.status, 401);
    assert.equal(invalid.code, 'UNAUTHORIZED');
  }
});

test('verifyDashboardBearerRequest rejects unverified emails and unauthorized emails with 403', async () => {
  const unverified = await verifyDashboardBearerRequest('Bearer tok-1', {
    verifyTokenFn: async () =>
      fakeToken({
        uid: 'u1',
        email: 'comercialagrovendedor@gmail.com',
        email_verified: false,
      }),
  });
  assert.equal(unverified.ok, false);
  if (!unverified.ok) {
    assert.equal(unverified.status, 403);
    assert.equal(unverified.code, 'FORBIDDEN');
  }

  const unauthorized = await verifyDashboardBearerRequest('Bearer tok-2', {
    verifyTokenFn: async () =>
      fakeToken({
        uid: 'u2',
        email: 'visitante@gmail.com',
        email_verified: true,
      }),
  });
  assert.equal(unauthorized.ok, false);
  if (!unauthorized.ok) {
    assert.equal(unauthorized.status, 403);
    assert.equal(unauthorized.code, 'FORBIDDEN');
  }
});

test('verifyDashboardBearerRequest authorizes commercial and admin Firebase users with roles', async () => {
  const commercial = await verifyDashboardBearerRequest('Bearer tok-commercial', {
    verifyTokenFn: async () =>
      fakeToken({
        uid: 'uid-com',
        email: 'ComercialAgrovendedor@gmail.com',
        email_verified: true,
        name: 'Comercial Agro',
      }),
  });
  assert.equal(commercial.ok, true);
  if (commercial.ok) {
    assert.equal(commercial.user.uid, 'uid-com');
    assert.equal(commercial.user.email, 'comercialagrovendedor@gmail.com');
    assert.equal(commercial.user.role, 'commercial');
    assert.equal(commercial.user.name, 'Comercial Agro');
  }

  const admin = await verifyDashboardBearerRequest('Bearer tok-admin', {
    verifyTokenFn: async () =>
      fakeToken({
        uid: 'uid-adm',
        email: 'cerutticonsultoria@gmail.com',
        email_verified: true,
      }),
  });
  assert.equal(admin.ok, true);
  if (admin.ok) {
    assert.equal(admin.user.role, 'admin');
  }
});

test('verifySameOriginMutation allows direct, appUrl, and proxied preview origins while blocking foreign origins', () => {
  assert.equal(
    verifySameOriginMutation({
      origin: 'https://evil.example',
      host: 'localhost:3000',
      xRequestedWith: 'XMLHttpRequest',
    }),
    false,
  );
  assert.equal(
    verifySameOriginMutation({
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
    }),
    true,
  );
  assert.equal(
    verifySameOriginMutation({
      host: 'localhost:3000',
      xRequestedWith: 'XMLHttpRequest',
    }),
    true,
  );
  assert.equal(
    verifySameOriginMutation({
      origin: 'https://ais-dev-demo-123.us-east1.run.app',
      host: 'localhost:3000',
      xRequestedWith: 'XMLHttpRequest',
    }),
    true,
  );
  assert.equal(
    verifySameOriginMutation({
      origin: 'https://ais-pre-demo-123.us-east1.run.app',
      host: '0.0.0.0:3000',
      appUrl: 'https://ais-dev-demo-123.us-east1.run.app',
      xRequestedWith: 'XMLHttpRequest',
    }),
    true,
  );
  assert.equal(verifySameOriginMutation({ host: 'localhost:3000' }), false);
});
