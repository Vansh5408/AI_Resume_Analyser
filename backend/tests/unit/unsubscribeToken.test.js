'use strict';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
  buildUnsubscribeUrl,
  isUnsubscribeTokenConfigured,
} = require('../../utils/unsubscribeToken');

const SAMPLE_UID = '507f1f77bcf86cd799439011';

describe('unsubscribeToken unit tests', () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
  });

  it('creates and verifies round-trip tokens for string and ObjectId-like inputs', () => {
    delete process.env.UNSUBSCRIBE_SECRET;
    process.env.JWT_SECRET = 'jwt-secret-for-unsubscribe-test';

    assert.equal(isUnsubscribeTokenConfigured(), true);
    const nowMs = 1_700_000_000_000;
    const token = createUnsubscribeToken(SAMPLE_UID, { nowMs, ttlMs: 3600_000 });
    assert.equal(typeof token, 'string');
    assert.equal(token.split('.').length, 2);

    const verified = verifyUnsubscribeToken(token, { nowMs: nowMs + 1000 });
    assert.deepEqual(verified, {
      userId: SAMPLE_UID,
      iat: nowMs,
      exp: nowMs + 3600_000,
    });

    const objIdLike = { toString: () => SAMPLE_UID };
    const token2 = createUnsubscribeToken(objIdLike, { nowMs });
    assert.equal(verifyUnsubscribeToken(token2, { nowMs }).userId, SAMPLE_UID);
    assert.equal(createUnsubscribeToken('not-an-object-id'), null);
  });

  it('isolates UNSUBSCRIBE_SECRET override from JWT_SECRET', () => {
    process.env.JWT_SECRET = 'shared-jwt-secret';
    delete process.env.UNSUBSCRIBE_SECRET;
    const jwtDerivedToken = createUnsubscribeToken(SAMPLE_UID);
    assert.ok(jwtDerivedToken);

    process.env.UNSUBSCRIBE_SECRET = 'dedicated-unsubscribe-secret';
    assert.equal(verifyUnsubscribeToken(jwtDerivedToken), null);

    const overrideToken = createUnsubscribeToken(SAMPLE_UID);
    assert.equal(verifyUnsubscribeToken(overrideToken).userId, SAMPLE_UID);

    process.env.UNSUBSCRIBE_SECRET = 'different-unsubscribe-secret';
    assert.equal(verifyUnsubscribeToken(overrideToken), null);
  });

  it('returns null when signing secrets are missing and respects explicit env in isUnsubscribeTokenConfigured', () => {
    delete process.env.UNSUBSCRIBE_SECRET;
    delete process.env.JWT_SECRET;

    assert.equal(isUnsubscribeTokenConfigured(), false);
    assert.equal(isUnsubscribeTokenConfigured({}), false);
    assert.equal(isUnsubscribeTokenConfigured({ JWT_SECRET: '   ' }), false);
    assert.equal(isUnsubscribeTokenConfigured({ JWT_SECRET: 'explicit-jwt' }), true);
    assert.equal(isUnsubscribeTokenConfigured({ UNSUBSCRIBE_SECRET: 'explicit-unsub' }), true);
    assert.equal(createUnsubscribeToken(SAMPLE_UID), null);
    assert.equal(verifyUnsubscribeToken('abc.def'), null);
    assert.equal(buildUnsubscribeUrl(SAMPLE_UID, 'https://api.example.com'), null);
  });

  it('rejects tampered tokens, malformed inputs, wrong purpose claims, and expired tokens', () => {
    process.env.UNSUBSCRIBE_SECRET = 'unsub-secret-tamper-test';
    const nowMs = 1_700_000_000_000;
    const token = createUnsubscribeToken(SAMPLE_UID, { nowMs, ttlMs: 10_000 });

    const [payloadB64, sigB64] = token.split('.');
    const flippedSig = `${sigB64.slice(0, -1)}${sigB64.endsWith('A') ? 'B' : 'A'}`;
    assert.equal(verifyUnsubscribeToken(`${payloadB64}.${flippedSig}`, { nowMs }), null);
    assert.equal(verifyUnsubscribeToken(`${payloadB64}x.${sigB64}`, { nowMs }), null);
    assert.equal(verifyUnsubscribeToken(`${token}.extra`, { nowMs }), null);
    assert.equal(verifyUnsubscribeToken('', { nowMs }), null);
    assert.equal(verifyUnsubscribeToken('a'.repeat(513), { nowMs }), null);
    assert.equal(verifyUnsubscribeToken(null, { nowMs }), null);
    assert.equal(verifyUnsubscribeToken('bad!.sig', { nowMs }), null);

    // Exact expiration boundary and after expiration both return null
    assert.equal(verifyUnsubscribeToken(token, { nowMs: nowMs + 10_000 }), null);
    assert.equal(verifyUnsubscribeToken(token, { nowMs: nowMs + 20_000 }), null);

    // TTL is capped to maxTtlMs
    const capped = createUnsubscribeToken(SAMPLE_UID, { nowMs, ttlMs: 365 * 86400_000 });
    const verifiedCapped = verifyUnsubscribeToken(capped, { nowMs });
    assert.equal(verifiedCapped.exp - verifiedCapped.iat, 90 * 86400_000);

    // Validly HMAC-signed payload with wrong purpose claim is rejected
    const key = crypto
      .createHmac('sha256', process.env.UNSUBSCRIBE_SECRET)
      .update('ai-careerforge-email-unsubscribe-v1')
      .digest();
    const wrongPurposeB64 = Buffer.from(
      JSON.stringify({ uid: SAMPLE_UID, p: 'other_purpose', iat: nowMs, exp: nowMs + 60_000 }),
      'utf8'
    ).toString('base64url');
    const wrongPurposeSig = crypto.createHmac('sha256', key).update(wrongPurposeB64).digest('base64url');
    assert.equal(verifyUnsubscribeToken(`${wrongPurposeB64}.${wrongPurposeSig}`, { nowMs }), null);
  });

  it('does not accept a JWT signed with the same JWT_SECRET as an unsubscribe token', () => {
    delete process.env.UNSUBSCRIBE_SECRET;
    process.env.JWT_SECRET = 'same-jwt-secret-value';

    const authJwt = jwt.sign(
      { id: SAMPLE_UID, uid: SAMPLE_UID, p: 'email_unsubscribe' },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    assert.equal(verifyUnsubscribeToken(authJwt), null);
  });

  it('builds valid unsubscribe URLs and rejects invalid/credential/query/hash base URLs', () => {
    process.env.UNSUBSCRIBE_SECRET = 'url-builder-secret';
    const nowMs = 1_700_000_000_000;

    const url = buildUnsubscribeUrl(SAMPLE_UID, 'https://api.example.com/v1///', { nowMs });
    assert.ok(url);
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://api.example.com');
    assert.equal(parsed.pathname, '/v1/api/auth/unsubscribe');
    const token = parsed.searchParams.get('token');
    assert.equal(verifyUnsubscribeToken(token, { nowMs }).userId, SAMPLE_UID);

    const invalidBases = [
      '',
      '   ',
      'not-a-url',
      'ftp://api.example.com',
      'javascript:alert(1)',
      'https://user:pass@api.example.com',
      'https://user@api.example.com',
      'https://api.example.com?foo=bar',
      'https://api.example.com#section',
    ];
    for (const base of invalidBases) {
      assert.equal(buildUnsubscribeUrl(SAMPLE_UID, base, { nowMs }), null, `expected null for ${base}`);
    }

    // Strict options.env isolation for create/verify/build
    const isolatedEnv = { UNSUBSCRIBE_SECRET: 'isolated-env-secret-123' };
    const isolatedToken = createUnsubscribeToken(SAMPLE_UID, { nowMs, env: isolatedEnv });
    assert.ok(isolatedToken);
    assert.equal(verifyUnsubscribeToken(isolatedToken, { nowMs }), null);
    assert.equal(verifyUnsubscribeToken(isolatedToken, { nowMs, env: {} }), null);
    assert.equal(verifyUnsubscribeToken(isolatedToken, { nowMs, env: isolatedEnv }).userId, SAMPLE_UID);

    // Production enforces https:// unless requireHttps: false is passed
    const prodEnv = { NODE_ENV: 'production', UNSUBSCRIBE_SECRET: process.env.UNSUBSCRIBE_SECRET };
    assert.equal(
      buildUnsubscribeUrl(SAMPLE_UID, 'http://api.example.com', {
        nowMs,
        env: prodEnv,
      }),
      null
    );
    const prodHttps = buildUnsubscribeUrl(SAMPLE_UID, 'https://api.example.com', {
      nowMs,
      env: prodEnv,
    });
    assert.ok(prodHttps && prodHttps.startsWith('https://api.example.com/api/auth/unsubscribe?token='));
    const prodOverride = buildUnsubscribeUrl(SAMPLE_UID, 'http://api.example.com', {
      nowMs,
      env: prodEnv,
      requireHttps: false,
    });
    assert.ok(prodOverride && prodOverride.startsWith('http://api.example.com/api/auth/unsubscribe?token='));
  });
});
