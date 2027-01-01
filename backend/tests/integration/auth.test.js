'use strict';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const {
  applyTestEnv,
  connectTestDb,
  clearTestCollections,
  dropAndDisconnectTestDb,
  startTestApp,
  registerAndLogin,
} = require('../helpers/testEnv');
const { installOpenAiStub } = require('../helpers/openaiStub');

applyTestEnv();
installOpenAiStub();

const User = require('../../models/User');
const { register: registerController } = require('../../controllers/authController');
const { createApp } = require('../../server');

describe('auth, JWT, lockout, profile & password integration tests', () => {
  let mongoose;
  let srv;

  before(async () => {
    mongoose = await connectTestDb();
    srv = await startTestApp(createApp());
  });

  beforeEach(async () => {
    await clearTestCollections(mongoose);
  });

  after(async () => {
    if (srv) await srv.close();
    await dropAndDisconnectTestDb(mongoose);
  });

  it('registers validly, ignores mass-assigned role:"admin", and strips sensitive fields', async () => {
    const { res, json } = await registerAndLogin(srv.baseUrl, {
      name: 'Alice\r\nTester',
      email: '  ALICE@Example.COM  ',
      password: 'ValidPassword#99',
      role: 'admin',
      targetRole: 'Backend Developer',
      experienceLevel: '1-2 Years',
    });
    assert.equal(res.status, 201);
    assert.equal(json.success, true);
    assert.ok(json.token);
    assert.equal(json.user.email, 'alice@example.com');
    assert.equal(json.user.name, 'Alice Tester');
    assert.equal(json.user.password, undefined);
    assert.equal(json.user.tokenVersion, undefined);
    assert.equal(json.user.failedLoginAttempts, undefined);
    assert.equal(json.user.lockUntil, undefined);
    assert.equal(json.user.aiUsageCount, undefined);

    const dbUser = await User.findById(json.user.id).lean();
    assert.equal(dbUser.role, 'user');

    // Duplicate email rejected
    const dup = await registerAndLogin(srv.baseUrl, {
      email: 'alice@example.com',
      password: 'AnotherPassword#88',
    });
    assert.equal(dup.res.status, 400);
    assert.equal(dup.json.code, 'EMAIL_EXISTS');
  });

  it('rejects weak, repeating, short, and >72-byte UTF-8 passwords on register', async () => {
    const badPasswords = [
      'short1!',
      'password123',
      'aaaaaaaaaa',
      'é'.repeat(37), // 74 UTF-8 bytes
      'a'.repeat(73),
    ];
    for (const password of badPasswords) {
      const { res, json } = await registerAndLogin(srv.baseUrl, { password });
      assert.equal(res.status, 400, `expected 400 for weak/invalid password len=${password.length}`);
      assert.equal(json.code, 'VALIDATION_ERROR');
      assert.equal(json.field, 'password');
    }

    // Verify targetRole / experienceLevel field-level validation without consuming the 10/15m registerLimiter budget
    const callRegister = async (body) => {
      const res = {
        statusCode: 200,
        locals: {},
        body: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          this.body = payload;
          return this;
        },
      };
      await registerController({ body }, res, (err) => {
        throw err;
      });
      return res;
    };

    const badRole = await callRegister({
      name: 'QA Tester',
      email: 'role-check@example.com',
      password: 'StrongPassword#2027!',
      targetRole: 'Unknown Role',
    });
    assert.equal(badRole.statusCode, 400);
    assert.equal(badRole.body.code, 'VALIDATION_ERROR');
    assert.equal(badRole.body.field, 'targetRole');
    assert.equal(badRole.locals.errorReason, 'invalid_target_role');

    const badLevel = await callRegister({
      name: 'QA Tester',
      email: 'level-check@example.com',
      password: 'StrongPassword#2027!',
      experienceLevel: 'Junior',
    });
    assert.equal(badLevel.statusCode, 400);
    assert.equal(badLevel.body.code, 'VALIDATION_ERROR');
    assert.equal(badLevel.body.field, 'experienceLevel');
    assert.equal(badLevel.locals.errorReason, 'invalid_experience_level');
  });

  it('pins JWT HS256/iss/aud/jti/tokenVersion and rejects alg:none, tampered, or missing tokenVersion', async () => {
    const { json } = await registerAndLogin(srv.baseUrl);
    const decoded = jwt.decode(json.token, { complete: true });
    assert.equal(decoded.header.alg, 'HS256');
    assert.equal(decoded.payload.iss, process.env.JWT_ISSUER);
    assert.equal(decoded.payload.aud, process.env.JWT_AUDIENCE);
    assert.ok(decoded.payload.jti);
    assert.equal(decoded.payload.tokenVersion, 0);

    const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(
      JSON.stringify({ id: json.user.id, tokenVersion: 0 })
    ).toString('base64url')}.`;
    const missingTv = jwt.sign(
      { id: json.user.id },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', issuer: process.env.JWT_ISSUER, audience: process.env.JWT_AUDIENCE }
    );
    const wrongAud = jwt.sign(
      { id: json.user.id, tokenVersion: 0 },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', issuer: process.env.JWT_ISSUER, audience: 'wrong-aud' }
    );
    const tampered = `${json.token.slice(0, -2)}XX`;

    for (const token of [unsigned, missingTv, wrongAud, tampered]) {
      const res = await fetch(`${srv.baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 401);
    }
  });

  it('revokes JWT on logout and enforces per-account lockout after 10 failed logins (429 ACCOUNT_LOCKED)', async () => {
    const { json, email, password } = await registerAndLogin(srv.baseUrl);
    const logoutRes = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${json.token}` },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${json.token}` },
    });
    assert.equal(afterLogout.status, 401);
    assert.equal((await afterLogout.json()).code, 'AUTH_TOKEN_REVOKED');

    // 10 failed logins lock the account
    for (let i = 0; i < 10; i += 1) {
      const fail = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'WrongPassword#1' }),
      });
      assert.equal(fail.status, 401);
      assert.equal((await fail.json()).code, 'INVALID_CREDENTIALS');
    }

    // 11th attempt even with CORRECT password returns 429 ACCOUNT_LOCKED
    const locked = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(locked.status, 429);
    assert.equal((await locked.json()).code, 'ACCOUNT_LOCKED');

    // Simulate lock expiration and verify successful login resets counters
    await User.updateOne({ email }, { $set: { lockUntil: new Date(Date.now() - 1000) } });
    const recovered = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(recovered.status, 200);
    const dbUser = await User.findOne({ email }).select('+failedLoginAttempts +lockUntil').lean();
    assert.equal(dbUser.failedLoginAttempts, 0);
    assert.equal(dbUser.lockUntil, null);
  });

  it('updates profile with empty strings to clear, rejects null (400), and handles password rotation', async () => {
    const { json, password } = await registerAndLogin(srv.baseUrl, {
      targetRole: 'Frontend Developer',
      experienceLevel: 'Fresher',
    });
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${json.token}`,
    };

    const nullReject = await fetch(`${srv.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ name: 'New Name', targetRole: null, experienceLevel: null }),
    });
    assert.equal(nullReject.status, 400);

    const clearOk = await fetch(`${srv.baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ name: 'New Name', targetRole: '', experienceLevel: '' }),
    });
    assert.equal(clearOk.status, 200);
    const cleared = await clearOk.json();
    assert.equal(cleared.user.name, 'New Name');
    assert.equal(cleared.user.targetRole, '');
    assert.equal(cleared.user.experienceLevel, '');

    // Wrong current password -> 401
    const wrongCur = await fetch(`${srv.baseUrl}/api/auth/password`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ currentPassword: 'Wrong#Password1', newPassword: 'BrandNew#Password2' }),
    });
    assert.equal(wrongCur.status, 401);

    // Same password -> 400
    const samePw = await fetch(`${srv.baseUrl}/api/auth/password`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ currentPassword: password, newPassword: password }),
    });
    assert.equal(samePw.status, 400);

    // >72-byte password -> 400
    const longPw = await fetch(`${srv.baseUrl}/api/auth/password`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ currentPassword: password, newPassword: 'é'.repeat(37) }),
    });
    assert.equal(longPw.status, 400);

    // Valid password change revokes old JWT and issues fresh JWT
    const changeOk = await fetch(`${srv.baseUrl}/api/auth/password`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ currentPassword: password, newPassword: 'BrandNew#Password2' }),
    });
    assert.equal(changeOk.status, 200);
    const { token: newToken } = await changeOk.json();
    assert.ok(newToken && newToken !== json.token);

    const oldCheck = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${json.token}` },
    });
    assert.equal(oldCheck.status, 401);
    const newCheck = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${newToken}` },
    });
    assert.equal(newCheck.status, 200);
  });
});
