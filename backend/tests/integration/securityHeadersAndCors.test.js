'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  applyTestEnv,
  connectTestDb,
  dropAndDisconnectTestDb,
  startTestApp,
} = require('../helpers/testEnv');
const { installOpenAiStub } = require('../helpers/openaiStub');

applyTestEnv({ FRONTEND_URL: 'http://localhost:5173,https://app.example.com' });
installOpenAiStub();

const User = require('../../models/User');
const { createApp } = require('../../server');

describe('security headers, CORS, health, payload limits & error redaction', () => {
  let mongoose;
  let srv;

  before(async () => {
    mongoose = await connectTestDb();
    srv = await startTestApp(createApp());
  });

  after(async () => {
    if (srv) await srv.close();
    await dropAndDisconnectTestDb(mongoose);
  });

  it('returns 200 JSON on GET / and 200 empty body on HEAD / for Render root probes', async () => {
    const getRes = await fetch(`${srv.baseUrl}/`);
    assert.equal(getRes.status, 200);
    assert.match(getRes.headers.get('content-type') || '', /application\/json/);
    assert.equal(getRes.headers.get('cache-control'), 'no-store');
    const getBody = await getRes.json();
    assert.equal(getBody.status, 'ok');
    assert.equal(getBody.service, 'AI CareerForge API');
    assert.ok(getBody.timestamp);

    const headRes = await fetch(`${srv.baseUrl}/`, { method: 'HEAD' });
    assert.equal(headRes.status, 200);
    assert.equal(await headRes.text(), '');
  });

  it('returns minimal payload on /api/health with security headers', async () => {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(Object.keys(body).sort(), ['status', 'timestamp']);
    assert.equal(body.status, 'ok');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.match(res.headers.get('content-security-policy') || '', /default-src 'none'/);
    assert.match(res.headers.get('cache-control') || '', /no-store/);
    assert.ok(res.headers.get('x-request-id'));
  });

  it('enforces CORS allowlist and credentials: false', async () => {
    const allowedOrigins = [
      'http://localhost:3000',
      'http://localhost:5173',
      'https://ai-resume-analyser-silk-theta.vercel.app',
      'https://ai-resume-analyser-l46g3wxj8-vansh-jindals-projects.vercel.app',
      'https://app.example.com',
    ];
    for (const origin of allowedOrigins) {
      const allowedRes = await fetch(`${srv.baseUrl}/api/health`, {
        headers: { Origin: origin },
      });
      assert.equal(allowedRes.status, 200, `expected 200 for allowed origin ${origin}`);
      assert.equal(allowedRes.headers.get('access-control-allow-origin'), origin);
      assert.equal(allowedRes.headers.get('access-control-allow-credentials'), null);

      const preflight = await fetch(`${srv.baseUrl}/api/auth/register`, {
        method: 'OPTIONS',
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, Authorization',
        },
      });
      assert.equal(preflight.status, 204, `expected 204 preflight for ${origin}`);
      assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
      assert.match(preflight.headers.get('access-control-allow-methods') || '', /\bPOST\b/);
      assert.match(preflight.headers.get('access-control-allow-headers') || '', /Content-Type/i);
      assert.match(preflight.headers.get('access-control-allow-headers') || '', /Authorization/i);
    }

    const regPost = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        Origin: 'https://ai-resume-analyser-l46g3wxj8-vansh-jindals-projects.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(regPost.status, 400);
    assert.equal(
      regPost.headers.get('access-control-allow-origin'),
      'https://ai-resume-analyser-l46g3wxj8-vansh-jindals-projects.vercel.app'
    );

    for (const badOrigin of [
      'https://evil.example.com',
      'https://app.example.com.evil.com',
      'null',
    ]) {
      const denied = await fetch(`${srv.baseUrl}/api/health`, {
        headers: { Origin: badOrigin },
      });
      assert.equal(denied.status, 403);
      const body = await denied.json();
      assert.equal(body.code, 'CORS_DENIED');
    }
  });

  it('denies localhost origins in production while keeping explicit Vercel https:// origins allowed', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFrontendUrl = process.env.FRONTEND_URL;
    let prodSrv;
    try {
      process.env.NODE_ENV = 'production';
      process.env.FRONTEND_URL = 'https://app.example.com';
      prodSrv = await startTestApp(createApp());

      for (const devOrigin of ['http://localhost:3000', 'http://localhost:5173']) {
        const denied = await fetch(`${prodSrv.baseUrl}/api/health`, {
          headers: { Origin: devOrigin },
        });
        assert.equal(denied.status, 403, `expected 403 for dev origin ${devOrigin} in production`);
        assert.equal((await denied.json()).code, 'CORS_DENIED');

        const deniedPreflight = await fetch(`${prodSrv.baseUrl}/api/auth/register`, {
          method: 'OPTIONS',
          headers: {
            Origin: devOrigin,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'Content-Type, Authorization',
          },
        });
        assert.equal(
          deniedPreflight.status,
          403,
          `expected 403 preflight for dev origin ${devOrigin} in production`
        );
        assert.equal((await deniedPreflight.json()).code, 'CORS_DENIED');
      }

      for (const prodOrigin of [
        'https://ai-resume-analyser-silk-theta.vercel.app',
        'https://ai-resume-analyser-l46g3wxj8-vansh-jindals-projects.vercel.app',
      ]) {
        const preflight = await fetch(`${prodSrv.baseUrl}/api/auth/register`, {
          method: 'OPTIONS',
          headers: {
            Origin: prodOrigin,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'Content-Type, Authorization',
          },
        });
        assert.equal(preflight.status, 204, `expected 204 preflight for ${prodOrigin} in production`);
        assert.equal(preflight.headers.get('access-control-allow-origin'), prodOrigin);
        assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
      }
    } finally {
      if (prodSrv) await prodSrv.close();
      if (prevNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prevNodeEnv;
      }
      if (prevFrontendUrl === undefined) {
        delete process.env.FRONTEND_URL;
      } else {
        process.env.FRONTEND_URL = prevFrontendUrl;
      }
    }
  });

  it('returns JSON 404 for unknown /api routes', async () => {
    const res = await fetch(`${srv.baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.code, 'NOT_FOUND');
  });

  it('rejects malformed JSON with 400 INVALID_JSON and >1MB payload with 413', async () => {
    const badJson = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email":"broken"',
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).code, 'INVALID_JSON');

    const huge = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(1024 * 1024 + 100) }),
    });
    assert.equal(huge.status, 413);
    assert.equal((await huge.json()).code, 'PAYLOAD_TOO_LARGE');
  });

  it('redacts unhandled 500 errors without leaking stack traces or secrets', async () => {
    const origFindOne = User.findOne;
    User.findOne = () => {
      throw new Error('Crash sk-supersecretkey12345 mongodb://admin:pw@cluster/db');
    };
    try {
      const res = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'victim@example.com', password: 'Password#2026!' }),
      });
      assert.equal(res.status, 500);
      const raw = await res.text();
      assert.ok(!raw.includes('stack'));
      assert.ok(!raw.includes('sk-supersecretkey12345'));
      assert.ok(!raw.includes('admin:pw'));
      const json = JSON.parse(raw);
      assert.deepEqual(json, {
        success: false,
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
      });
    } finally {
      User.findOne = origFindOne;
    }
  });
});
