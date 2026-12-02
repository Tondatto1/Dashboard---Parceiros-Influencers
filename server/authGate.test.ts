import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  claimInitialPasscode,
  createAuthGateStore,
  extractRequestSessionToken,
  isRateLimited,
  recordFailedAttempt,
  resolveAuthGateStatus,
  signSessionToken,
  verifyLoginAttempt,
  verifySameOriginMutation,
  verifySessionToken,
} from './authGate.ts';

test('requires initial setup only when env passcode and claimed hash are absent', () => {
  const store = createAuthGateStore();
  assert.deepEqual(resolveAuthGateStatus({}, store), {
    needsSetup: true,
    hasEnvPasscode: false,
  });

  const envWithPass = { DASHBOARD_ACCESS_PASSCODE: 'SecretPass#99' };
  assert.deepEqual(resolveAuthGateStatus(envWithPass, store), {
    needsSetup: false,
    hasEnvPasscode: true,
  });
});

test('first-run setup claims hashed passcode atomically and locks afterward', () => {
  const store = createAuthGateStore();
  const claim = claimInitialPasscode(
    {},
    store,
    'CustomPass#2027',
    'gestor@agrovendedor.com.br',
  );
  assert.equal(claim.ok, true);
  assert.ok(store.claimedPasscodeHash?.startsWith('scrypt$'));

  const secondClaim = claimInitialPasscode({}, store, 'AnotherPass#2027');
  assert.equal(secondClaim.ok, false);
  if (!secondClaim.ok) {
    assert.equal(secondClaim.status, 409);
  }

  const badLogin = verifyLoginAttempt({}, store, 'WrongPassword');
  assert.equal(badLogin.ok, false);

  const badEmailLogin = verifyLoginAttempt(
    {},
    store,
    'CustomPass#2027',
    'outro@agrovendedor.com.br',
  );
  assert.equal(badEmailLogin.ok, false);

  const okLogin = verifyLoginAttempt(
    {},
    store,
    'CustomPass#2027',
    'gestor@agrovendedor.com.br',
  );
  assert.equal(okLogin.ok, true);
});

test('configured env passcode overrides claimed fallback hash', () => {
  const store = createAuthGateStore();
  claimInitialPasscode({}, store, 'ClaimedPass#1');

  const env = { DASHBOARD_ACCESS_PASSCODE: 'EnvOverride#2' };
  assert.equal(verifyLoginAttempt(env, store, 'ClaimedPass#1').ok, false);
  assert.equal(verifyLoginAttempt(env, store, 'EnvOverride#2').ok, true);
});

test('session tokens sign, verify, extract from cookie, and respect revocation', () => {
  const store = createAuthGateStore();
  const key = 'test-signing-key-with-sufficient-length';
  const { token, payload } = signSessionToken(
    { email: 'admin@agrovendedor.com.br', remember: true, nowMs: 1_000_000 },
    key,
  );

  const cookieHeader = buildSessionCookieHeader(token, true);
  assert.match(cookieHeader, /HttpOnly/);
  assert.match(cookieHeader, /Secure/);
  assert.match(cookieHeader, /SameSite=None/);
  assert.match(cookieHeader, /Partitioned/);
  assert.match(cookieHeader, /Max-Age=/);

  const clearCookie = buildClearSessionCookieHeader();
  assert.match(clearCookie, /Max-Age=0/);

  const extracted = extractRequestSessionToken({
    cookie: `other=1; agro_session=${encodeURIComponent(token)}`,
  });
  assert.equal(extracted, token);

  const verified = verifySessionToken(extracted, key, store, 1_001_000);
  assert.equal(verified?.email, 'admin@agrovendedor.com.br');
  assert.equal(verified?.remember, true);

  store.revokedSessionIds.add(payload.sid);
  assert.equal(verifySessionToken(extracted, key, store, 1_001_000), null);
});

test('verifySameOriginMutation blocks mismatched origins and missing headers', () => {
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
      origin: 'https://painel.agrovendedor.com.br',
      host: 'localhost:3000',
      appUrl: 'https://painel.agrovendedor.com.br',
      xRequestedWith: 'XMLHttpRequest',
    }),
    true,
  );
  assert.equal(verifySameOriginMutation({ host: 'localhost:3000' }), false);
});

test('rate limiter locks after repeated failed attempts in window', () => {
  const store = createAuthGateStore();
  for (let i = 0; i < 8; i++) {
    assert.equal(isRateLimited(store, '127.0.0.1', 1000 + i), false);
    recordFailedAttempt(store, '127.0.0.1', 1000 + i);
  }
  assert.equal(isRateLimited(store, '127.0.0.1', 2000), true);
  assert.equal(isRateLimited(store, '127.0.0.1', 1000 + 6 * 60 * 1000), false);
});
