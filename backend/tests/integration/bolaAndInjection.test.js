'use strict';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  SAMPLE_RESUME_TEXT,
  SAMPLE_JD,
  applyTestEnv,
  createMinimalPdf,
  connectTestDb,
  clearTestCollections,
  dropAndDisconnectTestDb,
  startTestApp,
  buildMultipartBody,
  registerAndLogin,
} = require('../helpers/testEnv');
const { installOpenAiStub } = require('../helpers/openaiStub');

applyTestEnv();
installOpenAiStub();

const { createApp } = require('../../server');

describe('BOLA / IDOR isolation, invalid ObjectIds & NoSQL/prototype injection', () => {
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

  it('isolates User A resumes and interviews from User B across every :id route', async () => {
    const userA = await registerAndLogin(srv.baseUrl, { name: 'User A' });
    const userB = await registerAndLogin(srv.baseUrl, { name: 'User B' });
    const tokenA = userA.json.token;
    const tokenB = userB.json.token;

    // User A creates a resume analysis
    const mp = buildMultipartBody({
      fields: { jobDescription: SAMPLE_JD },
      files: [{ fieldName: 'resume', filename: 'a.pdf', buffer: createMinimalPdf(SAMPLE_RESUME_TEXT) }],
    });
    const rRes = await fetch(`${srv.baseUrl}/api/resume/analyze`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': mp.contentType },
      body: mp.body,
    });
    assert.equal(rRes.status, 201);
    const analysisId = (await rRes.json()).data.id;

    // User A creates an interview
    const iRes = await fetch(`${srv.baseUrl}/api/interview/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Full Stack Developer', experienceLevel: '1-2 Years', questionCount: 3 }),
    });
    assert.equal(iRes.status, 201);
    const interview = (await iRes.json()).data;
    const interviewId = interview.id;
    const questionId = interview.questions[0].id;

    const bHeaders = { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' };

    const checks = [
      [`/api/resume/${analysisId}`, 'GET'],
      [`/api/resume/${analysisId}/export?format=json`, 'GET'],
      [`/api/resume/${analysisId}/rescore`, 'POST', { resumeText: SAMPLE_RESUME_TEXT.join('\n') }],
      ['/api/resume/improve', 'POST', { analysisId }],
      [`/api/resume/${analysisId}/cover-letter`, 'POST', { companyName: 'Evil Corp' }],
      [`/api/resume/${analysisId}`, 'DELETE'],
      [`/api/interview/${interviewId}`, 'GET'],
      ['/api/interview/evaluate', 'POST', { interviewId, questionId, answer: 'Trying to steal interview answer.' }],
      [`/api/interview/${interviewId}/finish`, 'POST'],
      [`/api/interview/${interviewId}`, 'DELETE'],
      ['/api/interview/start', 'POST', { role: 'Backend Developer', experienceLevel: 'Fresher', questionCount: 3, resumeAnalysisId: analysisId }],
    ];

    for (const [url, method, payload] of checks) {
      const res = await fetch(`${srv.baseUrl}${url}`, {
        method,
        headers: bHeaders,
        body: payload ? JSON.stringify(payload) : undefined,
      });
      assert.equal(res.status, 404, `Expected 404 for User B on ${method} ${url}, got ${res.status}`);
    }

    // Verify User A's records are still intact
    assert.equal(
      (await fetch(`${srv.baseUrl}/api/resume/${analysisId}`, { headers: { Authorization: `Bearer ${tokenA}` } })).status,
      200
    );
    assert.equal(
      (await fetch(`${srv.baseUrl}/api/interview/${interviewId}`, { headers: { Authorization: `Bearer ${tokenA}` } })).status,
      200
    );

    // Invalid ObjectIds -> 400
    for (const url of [
      '/api/resume/not-an-id',
      '/api/resume/not-an-id/export',
      '/api/interview/bad-id',
    ]) {
      const bad = await fetch(`${srv.baseUrl}${url}`, { headers: { Authorization: `Bearer ${tokenA}` } });
      assert.equal(bad.status, 400);
    }
  });

  it('rejects NoSQL operators, dotted keys, and __proto__ keys across bodies and queries', async () => {
    const user = await registerAndLogin(srv.baseUrl);
    const headers = { Authorization: `Bearer ${user.json.token}`, 'Content-Type': 'application/json' };

    const payloads = [
      ['/api/auth/login', 'POST', { email: { $ne: '' }, password: { $gt: '' } }],
      ['/api/resume/improve', 'POST', { analysisId: { $ne: null } }],
      ['/api/auth/profile', 'PATCH', { 'role.level': 'admin' }],
      ['/api/auth/profile', 'PATCH', JSON.parse('{"__proto__":{"isAdmin":true}}')],
    ];
    for (const [url, method, body] of payloads) {
      const res = await fetch(`${srv.baseUrl}${url}`, {
        method,
        headers,
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).code, 'INVALID_INPUT_KEY');
    }

    const qRes = await fetch(`${srv.baseUrl}/api/resume/history?minScore[$gt]=0`, { headers });
    assert.equal(qRes.status, 400);
    assert.equal((await qRes.json()).code, 'INVALID_INPUT_KEY');
  });
});
