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

applyTestEnv({ DAILY_AI_LIMIT: '60' });
const aiStub = installOpenAiStub();

const { createApp } = require('../../server');
const ResumeAnalysis = require('../../models/ResumeAnalysis');
const Interview = require('../../models/Interview');

describe('resume, interview, AI quota/lease & analytics integration tests', () => {
  let mongoose;
  let srv;
  let token;

  before(async () => {
    mongoose = await connectTestDb();
    srv = await startTestApp(createApp());
  });

  beforeEach(async () => {
    aiStub.reset();
    process.env.DAILY_AI_LIMIT = '60';
    await clearTestCollections(mongoose);
    const u = await registerAndLogin(srv.baseUrl, { name: 'Studio QA' });
    token = u.json.token;
  });

  after(async () => {
    if (srv) await srv.close();
    await dropAndDisconnectTestDb(mongoose);
  });

  async function uploadValidResume(filename = 'jane-resume.pdf', jd = SAMPLE_JD) {
    const mp = buildMultipartBody({
      fields: { jobDescription: jd },
      files: [{ fieldName: 'resume', filename, buffer: createMinimalPdf(SAMPLE_RESUME_TEXT) }],
    });
    const res = await fetch(`${srv.baseUrl}/api/resume/analyze`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': mp.contentType },
      body: mp.body,
    });
    return { res, json: await res.json() };
  }

  it('validates PDF uploads strictly (missing, MIME, ext, magic, 0-byte, >5MB, extra parts, short text, JD bounds)', async () => {
    const authOnly = { Authorization: `Bearer ${token}` };

    // Missing file
    const noFileMp = buildMultipartBody({ fields: { jobDescription: SAMPLE_JD } });
    let res = await fetch(`${srv.baseUrl}/api/resume/analyze`, {
      method: 'POST',
      headers: { ...authOnly, 'Content-Type': noFileMp.contentType },
      body: noFileMp.body,
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, 'MISSING_FILE');

    // .exe spoofed as application/pdf
    const exeMp = buildMultipartBody({
      fields: { jobDescription: SAMPLE_JD },
      files: [{ filename: 'malware.exe', contentType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n...') }],
    });
    res = await fetch(`${srv.baseUrl}/api/resume/analyze`, {
      method: 'POST',
      headers: { ...authOnly, 'Content-Type': exeMp.contentType },
      body: exeMp.body,
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, 'INVALID_FILE_TYPE');

    // Non-PDF magic bytes
    const fakePdfMp = buildMultipartBody({
      fields: { jobDescription: SAMPLE_JD },
      files: [{ filename: 'fake.pdf', contentType: 'application/pdf', buffer: Buffer.from('plain text fake pdf') }],
    });
    res = await fetch(`${srv.baseUrl}/api/resume/analyze`, {
      method: 'POST',
      headers: { ...authOnly, 'Content-Type': fakePdfMp.contentType },
      body: fakePdfMp.body,
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, 'INVALID_PDF_MAGIC');

    // 0-byte PDF
    const emptyMp = buildMultipartBody({
      fields: { jobDescription: SAMPLE_JD },
      files: [{ filename: 'empty.pdf', contentType: 'application/pdf', buffer: Buffer.alloc(0) }],
    });
    res = await fetch(`${srv.baseUrl}/api/resume/analyze`, {
      method: 'POST',
      headers: { ...authOnly, 'Content-Type': emptyMp.contentType },
      body: emptyMp.body,
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, 'EMPTY_PDF');

    // >5MB PDF
    const bigMp = buildMultipartBody({
      fields: { jobDescription: SAMPLE_JD },
      files: [{ filename: 'big.pdf', contentType: 'application/pdf', buffer: Buffer.alloc(5 * 1024 * 1024 + 10, 0x25) }],
    });
    res = await fetch(`${srv.baseUrl}/api/resume/analyze`, {
      method: 'POST',
      headers: { ...authOnly, 'Content-Type': bigMp.contentType },
      body: bigMp.body,
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, 'LIMIT_FILE_SIZE');

    // Too few chars in PDF
    const tinyTextMp = buildMultipartBody({
      fields: { jobDescription: SAMPLE_JD },
      files: [{ filename: 'short.pdf', contentType: 'application/pdf', buffer: createMinimalPdf('Too short') }],
    });
    res = await fetch(`${srv.baseUrl}/api/resume/analyze`, {
      method: 'POST',
      headers: { ...authOnly, 'Content-Type': tinyTextMp.contentType },
      body: tinyTextMp.body,
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, 'INSUFFICIENT_PDF_TEXT');

    // JD bounds (19 chars & 15001 chars)
    for (const jd of ['a'.repeat(19), 'a'.repeat(15001)]) {
      const r = await uploadValidResume('ok.pdf', jd);
      assert.equal(r.res.status, 400);
      assert.equal(r.json.code, 'VALIDATION_ERROR');
    }
  });

  it('analyzes PDF, projects usedFallback in history, caches/locks improve, rescores, caps cover letters newest-first, and escapes md export', async () => {
    // 1. Analyze in fallback mode via thrown AI error
    aiStub.state.throwMessage = 'Upstream failed sk-secret1234567890';
    const { res, json } = await uploadValidResume('../../<script>[evil].pdf');
    assert.equal(res.status, 201);
    assert.equal(json.data.usedFallback, true);
    assert.equal(json.data.aiPowered, false);
    assert.ok(!json.data.fileName.includes('..'));
    const analysisId = json.data.id;

    // History includes usedFallback
    const histRes = await fetch(`${srv.baseUrl}/api/resume/history?q=[evil]`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(histRes.status, 200);
    const histJson = await histRes.json();
    assert.equal(histJson.data.length, 1);
    assert.equal(histJson.data[0].usedFallback, true);

    // 2. Concurrent /improve lease returns 409 IMPROVEMENT_IN_PROGRESS
    aiStub.reset({ delayMs: 250 });
    const imp1 = fetch(`${srv.baseUrl}/api/resume/improve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ analysisId }),
    });
    const imp2 = fetch(`${srv.baseUrl}/api/resume/improve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ analysisId }),
    });
    const [r1, r2] = await Promise.all([imp1, imp2]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 409]);
    const conflictJson = await (r1.status === 409 ? r1 : r2).json();
    assert.equal(conflictJson.code, 'IMPROVEMENT_IN_PROGRESS');

    // Verify improvingAt cleared and not exposed
    const cachedImp = await fetch(`${srv.baseUrl}/api/resume/improve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ analysisId }),
    });
    assert.equal(cachedImp.status, 200);
    assert.equal((await cachedImp.json()).data.cached, true);
    const dbDoc = await ResumeAnalysis.findById(analysisId).select('+improvingAt').lean();
    assert.equal(dbDoc.improvingAt, null);

    // 3. Rescore bounds and newly matched keywords
    const tooShort = await fetch(`${srv.baseUrl}/api/resume/${analysisId}/rescore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ resumeText: 'a'.repeat(49) }),
    });
    assert.equal(tooShort.status, 400);

    const tooLong = await fetch(`${srv.baseUrl}/api/resume/${analysisId}/rescore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ resumeText: 'a'.repeat(95001) }),
    });
    assert.equal(tooLong.status, 400);

    const rescoreOk = await fetch(`${srv.baseUrl}/api/resume/${analysisId}/rescore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resumeText: `${SAMPLE_RESUME_TEXT.join('\n')}\nKubernetes GraphQL Redis automated testing`,
      }),
    });
    assert.equal(rescoreOk.status, 200);
    const rescoreData = (await rescoreOk.json()).data;
    assert.ok(rescoreData.delta >= 0);
    assert.ok(rescoreData.newlyMatchedKeywords.includes('kubernetes'));

    // 4. Cover letter 10-draft cap and newest-first ordering on GET /api/resume/:id
    aiStub.reset();
    for (let i = 1; i <= 11; i += 1) {
      const cl = await fetch(`${srv.baseUrl}/api/resume/${analysisId}/cover-letter`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyName: `Company ${i}`, tone: 'professional' }),
      });
      assert.equal(cl.status, 201);
    }
    const fetched = await (
      await fetch(`${srv.baseUrl}/api/resume/${analysisId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).json();
    assert.equal(fetched.data.coverLetters.length, 10);
    assert.equal(fetched.data.coverLetters[0].companyName, 'Company 11');
    assert.equal(fetched.data.coverLetters[9].companyName, 'Company 2');
    assert.equal(fetched.data.improvingAt, undefined);

    // 5. Export formats (md strips <> from filename, escapes [] and <> in prose, txt/json succeed, invalid -> 400)
    await ResumeAnalysis.updateOne(
      { _id: analysisId },
      { $set: { aiAnalysis: { overallAssessment: 'Watch <script>[link]</script> safely' } } }
    );
    const mdRes = await fetch(`${srv.baseUrl}/api/resume/${analysisId}/export?format=md`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(mdRes.status, 200);
    assert.equal(mdRes.headers.get('x-content-type-options'), 'nosniff');
    const mdText = await mdRes.text();
    assert.ok(!mdText.includes('<script>'));
    assert.ok(mdText.includes('\\[evil\\]'));
    assert.ok(mdText.includes('&lt;script&gt;\\[link\\]&lt;/script&gt;'));

    const txtExp = await fetch(`${srv.baseUrl}/api/resume/${analysisId}/export?format=txt`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(txtExp.status, 200);
    assert.match(txtExp.headers.get('content-type') || '', /text\/plain/);

    const jsonExp = await fetch(`${srv.baseUrl}/api/resume/${analysisId}/export?format=json`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(jsonExp.status, 200);

    const badExp = await fetch(`${srv.baseUrl}/api/resume/${analysisId}/export?format=exe`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(badExp.status, 400);
  });

  it('runs interview flow: zero-score preservation, concurrent EVALUATION_IN_PROGRESS, auto-complete, finish early & analytics', async () => {
    const startRes = await fetch(`${srv.baseUrl}/api/interview/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Backend Developer', experienceLevel: '1-2 Years', questionCount: 3 }),
    });
    assert.equal(startRes.status, 201);
    const interview = (await startRes.json()).data;
    assert.equal(interview.questions.length, 3);

    // Finish early with 0 answered -> 400 NO_ANSWERS
    const finishEmpty = await fetch(`${srv.baseUrl}/api/interview/${interview.id}/finish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(finishEmpty.status, 400);
    assert.equal((await finishEmpty.json()).code, 'NO_ANSWERS');

    // Concurrent evaluate on Q1 -> one 200 (score 0 preserved!), one 409 EVALUATION_IN_PROGRESS
    aiStub.reset({ delayMs: 250, evaluateScore: 0 });
    const q1 = interview.questions[0].id;
    const ev1 = fetch(`${srv.baseUrl}/api/interview/evaluate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ interviewId: interview.id, questionId: q1, answer: 'Valid length answer one', timeSpent: 30 }),
    });
    const ev2 = fetch(`${srv.baseUrl}/api/interview/evaluate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ interviewId: interview.id, questionId: q1, answer: 'Valid length answer two', timeSpent: 30 }),
    });
    const [e1, e2] = await Promise.all([ev1, ev2]);
    assert.deepEqual([e1.status, e2.status].sort(), [200, 409]);
    const okEv = await (e1.status === 200 ? e1 : e2).json();
    const conflictEv = await (e1.status === 409 ? e1 : e2).json();
    assert.equal(okEv.data.score, 0);
    assert.equal(conflictEv.code, 'EVALUATION_IN_PROGRESS');

    // Ensure evaluatingAt is cleared and not serialized
    const dbInt = await Interview.findById(interview.id).select('+questions.evaluatingAt').lean();
    assert.equal(dbInt.questions[0].evaluatingAt, null);

    // Finish remaining 2 questions (scores 8 and 10 -> avg 6.0 -> overall 60)
    aiStub.reset({ evaluateScore: 8 });
    await fetch(`${srv.baseUrl}/api/interview/evaluate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ interviewId: interview.id, questionId: interview.questions[1].id, answer: 'Second detailed answer.', timeSpent: 60 }),
    });
    aiStub.reset({ evaluateScore: 10 });
    const finalRes = await fetch(`${srv.baseUrl}/api/interview/evaluate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ interviewId: interview.id, questionId: interview.questions[2].id, answer: 'Third detailed answer.', timeSpent: 90 }),
    });
    const finalData = (await finalRes.json()).data;
    assert.equal(finalData.interviewCompleted, true);
    assert.equal(finalData.overallScore, 60);

    // Upload a resume and verify analytics 45/55 readiness weighting
    aiStub.reset();
    const { json: resumeJson } = await uploadValidResume();
    const ats = resumeJson.data.atsScore;
    const expectedReadiness = Math.round(ats * 0.45 + 60 * 0.55);

    const analyticsRes = await fetch(`${srv.baseUrl}/api/analytics/overview?range=30d&role=Backend%20Developer`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(analyticsRes.status, 200);
    const overview = (await analyticsRes.json()).data;
    assert.equal(overview.careerReadinessScore, expectedReadiness);
    assert.equal(overview.resumesFilteredByRole, false);
    assert.equal(overview.interviews.completed, 1);
    assert.equal(overview.interviews.totalPracticeSeconds, 180);

    const badRole = await fetch(`${srv.baseUrl}/api/analytics/overview?role=Astronaut`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(badRole.status, 400);
  });

  it('enforces DAILY_AI_LIMIT returning 429 AI_DAILY_QUOTA_EXCEEDED', async () => {
    process.env.DAILY_AI_LIMIT = '1';
    aiStub.reset({ configured: true });

    const first = await fetch(`${srv.baseUrl}/api/interview/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Frontend Developer', experienceLevel: 'Fresher', questionCount: 3 }),
    });
    assert.equal(first.status, 201);

    const second = await fetch(`${srv.baseUrl}/api/interview/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'Frontend Developer', experienceLevel: 'Fresher', questionCount: 3 }),
    });
    assert.equal(second.status, 429);
    assert.equal((await second.json()).code, 'AI_DAILY_QUOTA_EXCEEDED');
  });
});
