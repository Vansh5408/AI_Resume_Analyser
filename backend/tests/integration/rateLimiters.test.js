'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  applyTestEnv,
  connectTestDb,
  dropAndDisconnectTestDb,
  startTestApp,
  registerAndLogin,
} = require('../helpers/testEnv');
const { installOpenAiStub } = require('../helpers/openaiStub');

applyTestEnv({ AI_RATE_LIMIT_MAX: '3', DAILY_AI_LIMIT: '100' });
installOpenAiStub();

const { createApp } = require('../../server');

describe('per-route and per-user rate limiters', () => {
  let mongoose;
  let srv;
  let tokenA;
  let tokenB;

  before(async () => {
    mongoose = await connectTestDb();
    srv = await startTestApp(createApp());
    tokenA = (await registerAndLogin(srv.baseUrl, { name: 'Rate A' })).json.token;
    tokenB = (await registerAndLogin(srv.baseUrl, { name: 'Rate B' })).json.token;
  });

  after(async () => {
    if (srv) await srv.close();
    await dropAndDisconnectTestDb(mongoose);
  });

  it('tracks aiLimiter per user (User A hitting 3 does not block User B)', async () => {
    const body = JSON.stringify({ role: 'Frontend Developer', experienceLevel: 'Fresher', questionCount: 3 });
    for (let i = 0; i < 3; i += 1) {
      const r = await fetch(`${srv.baseUrl}/api/interview/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
        body,
      });
      assert.equal(r.status, 201);
      assert.ok(r.headers.get('ratelimit-limit'));
    }
    const blockedA = await fetch(`${srv.baseUrl}/api/interview/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(blockedA.status, 429);
    assert.equal((await blockedA.json()).code, 'AI_RATE_LIMITED');

    const okB = await fetch(`${srv.baseUrl}/api/interview/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(okB.status, 201);
  });

  it('tracks passwordChangeLimiter per user after protect', async () => {
    const badBody = JSON.stringify({ currentPassword: 'bad', newPassword: 'bad' });
    for (let i = 0; i < 10; i += 1) {
      const r = await fetch(`${srv.baseUrl}/api/auth/password`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
        body: badBody,
      });
      assert.equal(r.status, 400);
    }
    const blockedA = await fetch(`${srv.baseUrl}/api/auth/password`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: badBody,
    });
    assert.equal(blockedA.status, 429);
    assert.equal((await blockedA.json()).code, 'PASSWORD_RATE_LIMITED');

    const okB = await fetch(`${srv.baseUrl}/api/auth/password`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body: badBody,
    });
    assert.equal(okB.status, 400);
  });

  it('tracks rescoreLimiter per user (30/15m)', async () => {
    const body = JSON.stringify({ resumeText: 'short' });
    for (let i = 0; i < 30; i += 1) {
      const r = await fetch(`${srv.baseUrl}/api/resume/507f1f77bcf86cd799439011/rescore`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
        body,
      });
      assert.equal(r.status, 400);
    }
    const blockedA = await fetch(`${srv.baseUrl}/api/resume/507f1f77bcf86cd799439011/rescore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(blockedA.status, 429);
    assert.equal((await blockedA.json()).code, 'RESCORE_RATE_LIMITED');

    const okB = await fetch(`${srv.baseUrl}/api/resume/507f1f77bcf86cd799439011/rescore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
      body,
    });
    assert.equal(okB.status, 400);
  });

  it('enforces registerLimiter (10/15m) and loginLimiter (15/15m) while keeping /api/health exempt', async () => {
    // 2 registrations already occurred in before(), so 8 more reach 10
    for (let i = 0; i < 8; i += 1) {
      const r = await fetch(`${srv.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(r.status, 400);
    }
    const blockedReg = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(blockedReg.status, 429);
    assert.equal((await blockedReg.json()).code, 'REGISTER_RATE_LIMITED');

    for (let i = 0; i < 15; i += 1) {
      const r = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(r.status, 400);
    }
    const blockedLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(blockedLogin.status, 429);
    assert.equal((await blockedLogin.json()).code, 'LOGIN_RATE_LIMITED');

    const health = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(health.status, 200);
  });
});
