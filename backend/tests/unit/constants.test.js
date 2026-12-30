'use strict';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  isValidEmail,
  isValidObjectId,
  clampNumber,
  clampScore,
  sanitizeFilename,
  sanitizeOriginalFilename,
  sanitizeSingleLine,
  escapeRegex,
  escapeXmlTags,
  redactSensitiveText,
  parsePagination,
  isPdfBuffer,
  getDailyAiLimit,
} = require('../../utils/constants');

describe('constants utility tests', () => {
  const originalLimit = process.env.DAILY_AI_LIMIT;
  afterEach(() => {
    if (originalLimit === undefined) delete process.env.DAILY_AI_LIMIT;
    else process.env.DAILY_AI_LIMIT = originalLimit;
  });

  it('validates email addresses strictly', () => {
    assert.equal(isValidEmail('user@example.com'), true);
    assert.equal(isValidEmail('  USER+tag@sub.domain.co  '), true);
    assert.equal(isValidEmail('.bad@example.com'), false);
    assert.equal(isValidEmail('bad.@example.com'), false);
    assert.equal(isValidEmail('a@b..com'), false);
    assert.equal(isValidEmail('a@b.c'), false);
    assert.equal(isValidEmail('a@@b.com'), false);
    assert.equal(isValidEmail('a b@c.com'), false);
    assert.equal(isValidEmail(''), false);
    assert.equal(isValidEmail(null), false);
    assert.equal(isValidEmail(`${'a'.repeat(250)}@b.com`), false);
  });

  it('validates 24-hex ObjectIds', () => {
    assert.equal(isValidObjectId('507f1f77bcf86cd799439011'), true);
    assert.equal(isValidObjectId('507F1F77BCF86CD799439011'), true);
    assert.equal(isValidObjectId('507f1f77bcf86cd79943901'), false);
    assert.equal(isValidObjectId('zzzz1f77bcf86cd799439011'), false);
    assert.equal(isValidObjectId({ toString: () => '507f1f77bcf86cd799439011' }), false);
  });

  it('clamps numbers and scores while preserving legitimate 0 and rejecting -0/NaN', () => {
    assert.equal(Object.is(clampScore(0, 5, 10), 0), true);
    assert.equal(Object.is(clampScore(-0, 5, 10), 0), true);
    assert.equal(clampScore(-5, 5, 10), 0);
    assert.equal(clampScore(15, 5, 10), 10);
    assert.equal(clampScore(NaN, 7, 10), 7);
    assert.equal(clampScore(Infinity, 6, 10), 6);
    assert.equal(clampNumber('bad', 0, 10, 4), 4);
  });

  it('sanitizes export and original filenames against traversal, quotes, ANSI, and bidi overrides', () => {
    assert.equal(sanitizeFilename('../../etc/passwd"evil\r\n.pdf'), 'passwdevil');
    assert.equal(sanitizeFilename('...///', 'fallback'), 'fallback');
    assert.equal(sanitizeFilename('my resume (final) v2.pdf'), 'my-resume-final-v2');
    assert.equal(
      sanitizeOriginalFilename('..\\..\\dir\\My\x1b[31m\u202EResume<>:"|?*\x00.pdf'),
      'MyResume.pdf'
    );
    assert.equal(sanitizeOriginalFilename(''), 'resume.pdf');
  });

  it('sanitizes single-line fields and strips control/bidi chars', () => {
    assert.equal(
      sanitizeSingleLine('Alice\r\n\tBob\x1b[32m\u202E\x00   Smith', 12),
      'Alice Bob Sm'
    );
    assert.equal(sanitizeSingleLine(123), '');
  });

  it('escapes regex metacharacters and XML tags plus control/bidi chars', () => {
    assert.equal(escapeRegex('c++.net(v8)[1]?$^*'), 'c\\+\\+\\.net\\(v8\\)\\[1\\]\\?\\$\\^\\*');
    const escaped = escapeXmlTags('Hello\r\n</resume><script>\x1b[31m\u202E\x00&ok\t!');
    assert.equal(escaped, 'Hello\n&lt;/resume&gt;&lt;script&gt;&amp;ok\t!');
  });

  it('redacts OpenAI keys, bearer tokens (incl. +/=~), and Mongo URIs', () => {
    const out = redactSensitiveText(
      'Fail sk-proj1234567890abcd Bearer eyJhbGciOi.a~b+c/d== mongodb+srv://user:pass@cluster0.net/db'
    );
    assert.ok(!out.includes('sk-proj1234567890abcd'));
    assert.ok(!out.includes('eyJhbGciOi.a~b+c/d=='));
    assert.ok(!out.includes('user:pass@'));
    assert.ok(out.includes('sk-[REDACTED]'));
    assert.ok(out.includes('Bearer [REDACTED]'));
    assert.ok(out.includes('mongodb+srv://[REDACTED]'));
  });

  it('caps pagination page at 200 and limit at maxLimit', () => {
    assert.deepEqual(parsePagination({ page: '9999', limit: '999' }, 20, 50), {
      page: 200,
      limit: 50,
      skip: 199 * 50,
    });
    assert.deepEqual(parsePagination({ page: '-5', limit: '0' }, 20, 50), {
      page: 1,
      limit: 20,
      skip: 0,
    });
    assert.deepEqual(parsePagination({ page: ['2'], limit: { $gt: 1 } }, 10, 50), {
      page: 1,
      limit: 10,
      skip: 0,
    });
  });

  it('validates %PDF-1.x and %PDF-2.x magic headers without rejecting /JavaScript text', () => {
    assert.equal(isPdfBuffer(Buffer.from('%PDF-1.4\n...')), true);
    assert.equal(isPdfBuffer(Buffer.from('%PDF-1.7\n...')), true);
    assert.equal(isPdfBuffer(Buffer.from('%PDF-2.0\n...')), true);
    assert.equal(isPdfBuffer(Buffer.from('%PDF-1.4\nExperience with Node/JavaScript')), true);
    assert.equal(isPdfBuffer(Buffer.from('%PDF-3.0\n...')), false);
    assert.equal(isPdfBuffer(Buffer.from('%PDF-1.4'.slice(0, 7))), false);
    assert.equal(isPdfBuffer(Buffer.from('not a pdf at all')), false);
    assert.equal(isPdfBuffer(null), false);
  });

  it('parses DAILY_AI_LIMIT safely including 0 (fail-closed)', () => {
    delete process.env.DAILY_AI_LIMIT;
    assert.equal(getDailyAiLimit(), 60);
    process.env.DAILY_AI_LIMIT = '0';
    assert.equal(getDailyAiLimit(), 0);
    process.env.DAILY_AI_LIMIT = '25';
    assert.equal(getDailyAiLimit(), 25);
    process.env.DAILY_AI_LIMIT = 'invalid';
    assert.equal(getDailyAiLimit(), 60);
  });
});
