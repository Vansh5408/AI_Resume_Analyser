'use strict';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { redactSecretPatterns, rejectDangerousKeys } = require('../../middleware/security');
const { parseJwtExpiresIn } = require('../../middleware/auth');
const { validateEnv, resolveTrustProxy } = require('../../server');
const { connectDB } = require('../../config/db');

function runMiddleware(mw, req) {
  let nextCalled = false;
  let statusCode = null;
  let body = null;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };
  mw(req, res, () => {
    nextCalled = true;
  });
  return { nextCalled, statusCode, body };
}

describe('security middleware, env, jwt config & db TLS guards', () => {
  const savedEnv = { ...process.env };
  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
  });

  it('redacts secrets in middleware helper', () => {
    const clean = redactSecretPatterns(
      'err sk-abcd1234567890 Bearer tok.en.sig mongodb://admin:secret@host/db'
    );
    assert.equal(clean, 'err sk-[REDACTED] Bearer [REDACTED] mongodb://[REDACTED]');
  });

  it('rejects $ operators, dotted keys, prototype keys, and deep nesting', () => {
    const badInputs = [
      { body: { email: { $ne: '' } }, query: {} },
      { body: { 'a.b': 1 }, query: {} },
      { body: JSON.parse('{"__proto__":{"polluted":true}}'), query: {} },
      { body: { constructor: { prototype: {} } }, query: {} },
      { body: { prototype: {} }, query: {} },
      { body: {}, query: { $where: '1' } },
      { body: {}, query: { 'user.role': 'admin' } },
    ];
    for (const req of badInputs) {
      const result = runMiddleware(rejectDangerousKeys, {
        ...req,
        method: 'POST',
        path: '/api/test',
        originalUrl: '/api/test',
      });
      assert.equal(result.nextCalled, false);
      assert.equal(result.statusCode, 400);
      assert.equal(result.body.code, 'INVALID_INPUT_KEY');
    }

    // Nesting depth > 10
    let nested = { leaf: 'ok' };
    for (let i = 0; i < 12; i += 1) nested = { child: nested };
    const deepRes = runMiddleware(rejectDangerousKeys, {
      body: nested,
      query: {},
      method: 'POST',
      path: '/api/test',
      originalUrl: '/api/test',
    });
    assert.equal(deepRes.statusCode, 400);
    assert.equal(deepRes.body.code, 'PAYLOAD_TOO_DEEP');
  });

  it('allows legitimate string values containing $ and . plus Buffers and Dates', () => {
    const okRes = runMiddleware(rejectDangerousKeys, {
      body: {
        email: 'jane.doe@example.com',
        resumeText: 'Saved $12,000 using Node.js and .NET8',
        when: new Date(),
        blob: Buffer.from('abc'),
      },
      query: { q: 'resume.v2.pdf' },
      method: 'POST',
      path: '/api/test',
      originalUrl: '/api/test',
    });
    assert.equal(okRes.nextCalled, true);
  });

  it('validates parseJwtExpiresIn strictly and enforces 30d production cap', () => {
    assert.equal(parseJwtExpiresIn('7d', { enforceMax: true }).value, '7d');
    assert.equal(parseJwtExpiresIn('30d', { enforceMax: true }).value, '30d');
    assert.throws(() => parseJwtExpiresIn('31d', { enforceMax: true }), /30d/);
    assert.throws(() => parseJwtExpiresIn('0s'));
    assert.throws(() => parseJwtExpiresIn('1y'));
    assert.throws(() => parseJwtExpiresIn('abc'));
  });

  it('fails closed in validateEnv under production misconfiguration', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb+srv://u:p@example.mongodb.net/app';
    process.env.JWT_SECRET = 'a'.repeat(48);
    process.env.FRONTEND_URL = 'https://app.example.com';
    process.env.TRUST_PROXY = '1';
    process.env.JWT_EXPIRES_IN = '7d';
    assert.doesNotThrow(() => validateEnv());

    process.env.TRUST_PROXY = 'true';
    assert.throws(() => validateEnv(), /TRUST_PROXY/i);
    process.env.TRUST_PROXY = '1';

    process.env.JWT_SECRET = 'short-secret';
    assert.throws(() => validateEnv(), /JWT_SECRET/i);
    process.env.JWT_SECRET = 'a'.repeat(48);

    process.env.FRONTEND_URL = 'http://insecure.example.com';
    assert.throws(() => validateEnv(), /https/i);
    process.env.FRONTEND_URL = 'https://app.example.com';

    process.env.JWT_EXPIRES_IN = '90d';
    assert.throws(() => validateEnv(), /30d/i);
    process.env.JWT_EXPIRES_IN = '7d';

    process.env.PORT = '99999';
    assert.throws(() => validateEnv(), /PORT/i);
    delete process.env.PORT;

    for (const badLimit of ['-1', '12.5', 'abc', '10001']) {
      process.env.DAILY_AI_LIMIT = badLimit;
      assert.throws(() => validateEnv(), /DAILY_AI_LIMIT/i);
    }
    process.env.DAILY_AI_LIMIT = '0';
    assert.doesNotThrow(() => validateEnv());
  });

  it('defaults TRUST_PROXY to 1 on Render even if NODE_ENV is not production', () => {
    delete process.env.TRUST_PROXY;
    process.env.NODE_ENV = 'development';
    delete process.env.RENDER;
    assert.equal(resolveTrustProxy(), false);

    process.env.RENDER = 'true';
    assert.equal(resolveTrustProxy(), 1);

    process.env.TRUST_PROXY = 'false';
    assert.equal(resolveTrustProxy(), false);
  });

  it('enforces TLS on remote MongoDB URIs in production (and allows multi-host IPv6 loopback)', async () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGODB_URI = 'mongodb://remote-db.internal:27017/app';
    await assert.rejects(() => connectDB(), /TLS/i);

    process.env.MONGODB_URI = 'mongodb://remote-db.internal:27017/app?tls=false';
    await assert.rejects(() => connectDB(), /TLS/i);

    process.env.MONGODB_URI = 'mongodb+srv://user:pass@cluster.example.net/app?tls=false';
    await assert.rejects(() => connectDB(), /TLS/i);

    process.env.MONGODB_URI = '"mongodb+srv://user:pass@cluster.example.net/app"';
    await assert.rejects(() => connectDB(), /quotes/i);

    process.env.RENDER = 'true';
    process.env.MONGODB_URI = 'mongodb://localhost:27017/app';
    await assert.rejects(() => connectDB(), /Render/i);
    delete process.env.RENDER;

    process.env.MONGODB_URI = 'mongodb://[::1]:27017,[::1]:27018/app?serverSelectionTimeoutMS=250';
    await assert.rejects(
      () => connectDB(),
      (err) => !/TLS/i.test(err.message)
    );
  });
});
