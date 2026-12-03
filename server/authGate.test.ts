import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUTHORIZED_LOGIN_ID,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  claimInitialPasscode,
  createAuthGateStore,
  extractRequestSessionToken,
  isRateLimited,
  normalizeLoginIdentifier,
  recordFailedAttempt,
  resolveAuthGateStatus,
  signSessionToken,
  verifyLoginAttempt,
  verifySameOriginMutation,
  verifySessionToken,
} from './authGate.ts';

test('normalizes both standard emails and domain login identifiers', () => {
  assert.equal(
    normalizeLoginIdentifier('  ComercialAgrovendedor.com.br\u200B '),
    'comercialagrovendedor.com.br',
  );
  assert.equal(
    normalizeLoginIdentifier('Comercial@Agrovendedor.com.br'),
    'comercial@agrovendedor.com.br',
  );
  assert.equal(normalizeLoginIdentifier(''), null);
  assert.equal(normalizeLoginIdentifier('sem_ponto'), null);
  assert.equal(normalizeLoginIdentifier('com espaco.com.br'), null);
});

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
    'comercialagrovendedor@gmail.com',
  );
  assert.equal(claim.ok, true);
  assert.ok(store.claimedPasscodeHash?.startsWith('scrypt$'));

  const secondClaim = claimInitialPasscode({}, store, 'AnotherPass#2027');
  assert.equal(secondClaim.ok, false);
  if (!secondClaim.ok) {
    assert.equal(secondClaim.status, 409);
  }

  const badLogin = verifyLoginAttempt(
    {},
    store,
    'WrongPassword',
    'comercialagrovendedor@gmail.com',
  );
  assert.equal(badLogin.ok, false);
  if (!badLogin.ok) {
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.isCredentialFailure, true);
  }

  const badEmailLogin = verifyLoginAttempt(
    {},
    store,
    'CustomPass#2027',
    'outro@agrovendedor.com.br',
  );
  assert.equal(badEmailLogin.ok, false);
  if (!badEmailLogin.ok) {
    assert.equal(badEmailLogin.status, 401);
    assert.equal(badEmailLogin.isCredentialFailure, true);
  }

  const okLogin = verifyLoginAttempt(
    {},
    store,
    'CustomPass#2027',
    'comercialagrovendedor@gmail.com',
  );
  assert.equal(okLogin.ok, true);
});

test('configured env passcode defaults authorized login to comercialagrovendedor@gmail.com and supports override', () => {
  const store = createAuthGateStore();
  claimInitialPasscode({}, store, 'ClaimedPass#1', 'antigo@agrovendedor.com.br');

  const envDefaultId = { DASHBOARD_ACCESS_PASSCODE: 'EnvOverride#2' };
  assert.equal(
    verifyLoginAttempt(envDefaultId, store, 'ClaimedPass#1', DEFAULT_AUTHORIZED_LOGIN_ID).ok,
    false,
  );
  assert.equal(
    verifyLoginAttempt(envDefaultId, store, 'EnvOverride#2', 'outro@agrovendedor.com.br').ok,
    false,
  );
  const okDefault = verifyLoginAttempt(
    envDefaultId,
    store,
    'EnvOverride#2',
    'ComercialAgrovendedor@gmail.com',
  );
  assert.equal(okDefault.ok, true);
  if (okDefault.ok) {
    assert.equal(okDefault.email, 'comercialagrovendedor@gmail.com');
  }

  const envCustomId = {
    DASHBOARD_ACCESS_PASSCODE: 'EnvOverride#2',
    DASHBOARD_ACCESS_EMAIL: 'gestor@agrovendedor.com.br',
  };
  assert.equal(
    verifyLoginAttempt(envCustomId, store, 'EnvOverride#2', DEFAULT_AUTHORIZED_LOGIN_ID).ok,
    false,
  );
  assert.equal(
    verifyLoginAttempt(envCustomId, store, 'EnvOverride#2', 'gestor@agrovendedor.com.br').ok,
    true,
  );
});

test('missing or invalid identifier returns 400 without counting as credential failure', () => {
  const store = createAuthGateStore();
  const env = { DASHBOARD_ACCESS_PASSCODE: 'EnvOverride#2' };

  const missingId = verifyLoginAttempt(env, store, 'EnvOverride#2', '');
  assert.equal(missingId.ok, false);
  if (!missingId.ok) {
    assert.equal(missingId.status, 400);
    assert.equal(missingId.isCredentialFailure, false);
  }

  const invalidId = verifyLoginAttempt(env, store, 'EnvOverride#2', 'invalido');
  assert.equal(invalidId.ok, false);
  if (!invalidId.ok) {
    assert.equal(invalidId.status, 400);
    assert.equal(invalidId.isCredentialFailure, false);
  }
});

test('session tokens sign, verify, extract from cookie, and respect revocation', () => {
  const store = createAuthGateStore();
  const key = 'test-signing-key-with-sufficient-length';
  const { token, payload } = signSessionToken(
    { email: DEFAULT_AUTHORIZED_LOGIN_ID, remember: true, nowMs: 1_000_000 },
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
  assert.equal(verified?.email, DEFAULT_AUTHORIZED_LOGIN_ID);
  assert.equal(verified?.remember, true);

  store.revokedSessionIds.add(payload.sid);
  assert.equal(verifySessionToken(extracted, key, store, 1_001_000), null);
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
