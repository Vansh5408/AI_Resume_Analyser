'use strict';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { redactForLog, logJobEvent, createJobLogger } = require('../../utils/jobLogger');
const { redactSecretPatterns } = require('../../middleware/security');

describe('jobLogger and security secret redaction unit tests', () => {
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;

  afterEach(() => {
    console.log = originalLog;
    console.warn = originalWarn;
    console.error = originalError;
  });

  it('scrubs Brevo, OpenAI, Bearer, and MongoDB secrets in middleware redactSecretPatterns', () => {
    const raw = [
      'brevo=xkeysib-1234567890abcdef',
      'smtp=xsmtpsib-abcdef1234567890',
      'openai=sk-proj1234567890abcdef',
      'auth=Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
      'db=mongodb+srv://user:pass@cluster0.example.net/prod?retryWrites=true',
      'local=mongodb://admin:secret@127.0.0.1:27017/app',
    ].join(' ');

    const clean = redactSecretPatterns(raw);
    assert.equal(clean.includes('xkeysib-1234567890abcdef'), false);
    assert.equal(clean.includes('xsmtpsib-abcdef1234567890'), false);
    assert.equal(clean.includes('sk-proj1234567890abcdef'), false);
    assert.equal(clean.includes('eyJhbGciOiJIUzI1NiJ9'), false);
    assert.equal(clean.includes('user:pass'), false);
    assert.equal(clean.includes('admin:secret'), false);
    assert.match(clean, /brevo=\[REDACTED\]/);
    assert.match(clean, /smtp=\[REDACTED\]/);
    assert.match(clean, /openai=sk-\[REDACTED\]/);
    assert.match(clean, /auth=Bearer \[REDACTED\]/);
  });

  it('emits structured single-line JSON logs routed by level', () => {
    const captured = { log: [], warn: [], error: [] };
    console.log = (line) => captured.log.push(line);
    console.warn = (line) => captured.warn.push(line);
    console.error = (line) => captured.error.push(line);

    const logger = createJobLogger({
      job: 'cleanup',
      runId: 'cleanup-run-1',
      instanceId: 'inst-1',
    });

    logger.info('cleanup_started', 'Starting cleanup', { durationMs: 42, status: 'succeeded', deleted: 3 });
    logger.warn('cleanup_warn', 'Skipped file', { reason: 'symlink' });
    logger.error('cleanup_err', 'Failure xkeysib-secret999999', { durationMs: -10, status: 'failed' });
    logJobEvent({ level: 'verbose', job: 'misc', event: 'evt', message: 'hi' });

    assert.equal(captured.log.length, 2);
    assert.equal(captured.warn.length, 1);
    assert.equal(captured.error.length, 1);

    const infoEntry = JSON.parse(captured.log[0]);
    assert.equal(infoEntry.scope, 'cron');
    assert.equal(infoEntry.level, 'info');
    assert.equal(infoEntry.job, 'cleanup');
    assert.equal(infoEntry.runId, 'cleanup-run-1');
    assert.equal(infoEntry.instanceId, 'inst-1');
    assert.equal(infoEntry.event, 'cleanup_started');
    assert.equal(infoEntry.message, 'Starting cleanup');
    assert.equal(infoEntry.durationMs, 42);
    assert.equal(infoEntry.status, 'succeeded');
    assert.deepEqual(infoEntry.meta, { deleted: 3 });
    assert.ok(!Number.isNaN(Date.parse(infoEntry.timestamp)));

    const errEntry = JSON.parse(captured.error[0]);
    assert.equal(errEntry.level, 'error');
    assert.equal(errEntry.durationMs, 0);
    assert.equal(errEntry.message.includes('secret999999'), false);

    const fallbackLevelEntry = JSON.parse(captured.log[1]);
    assert.equal(fallbackLevelEntry.level, 'info');
  });

  it('redacts sensitive keys and secret patterns recursively', () => {
    const out = redactForLog({
      password: 'myPassword123',
      token: 'tok-value',
      apiKey: 'key-value',
      api_key: 'key-value-2',
      secret: 'sec-value',
      authorization: 'Bearer abc.def.ghi',
      cookie: 'sid=xyz',
      mongoUri: 'mongodb+srv://u:p@host/db',
      sentryDsn: 'https://key@sentry.io/1',
      nested: {
        message: 'failed with xkeysib-aaaabbbbcccc and xsmtpsib-ddddeeeeffff and sk-1234567890 for user.test+1@example.com',
        header: 'Bearer super.secret.token',
        db: 'mongodb://root:pass@localhost:27017/mydb',
      },
      services: {
        email: {
          hasApiKey: true,
        },
        disabled: {
          hasApiKey: false,
        },
      },
      invalidFlag: {
        hasApiKey: 'xkeysib-should-redact-1234',
      },
    });

    assert.equal(out.password, '[REDACTED]');
    assert.equal(out.token, '[REDACTED]');
    assert.equal(out.apiKey, '[REDACTED]');
    assert.equal(out.api_key, '[REDACTED]');
    assert.equal(out.secret, '[REDACTED]');
    assert.equal(out.authorization, '[REDACTED]');
    assert.equal(out.cookie, '[REDACTED]');
    assert.equal(out.mongoUri, '[REDACTED]');
    assert.equal(out.sentryDsn, '[REDACTED]');
    assert.equal(out.nested.message.includes('aaaabbbbcccc'), false);
    assert.equal(out.nested.message.includes('ddddeeeeffff'), false);
    assert.equal(out.nested.message.includes('1234567890'), false);
    assert.equal(out.nested.message.includes('user.test+1@example.com'), false);
    assert.match(out.nested.message, /\[REDACTED_EMAIL\]/);
    assert.equal(out.nested.header, 'Bearer [REDACTED]');
    assert.equal(out.nested.db.includes('root:pass'), false);
    assert.equal(out.services.email.hasApiKey, true);
    assert.equal(out.services.disabled.hasApiKey, false);
    assert.equal(out.invalidFlag.hasApiKey, '[REDACTED]');
  });

  it('handles circular references, depth caps, throwing getters, truncation, and special types', () => {
    const circular = { label: 'root' };
    circular.self = circular;

    let deep = { leaf: 'end' };
    for (let i = 0; i < 10; i += 1) {
      deep = { child: deep };
    }

    const withThrowingGetter = { safe: 'ok' };
    Object.defineProperty(withThrowingGetter, 'boom', {
      enumerable: true,
      get() {
        throw new Error('getter exploded');
      },
    });

    const bigArr = Array.from({ length: 55 }, (_, i) => i);
    const bigObj = {};
    for (let i = 0; i < 55; i += 1) {
      bigObj[`k${i}`] = i;
    }

    const err = new Error('boom sk-secret12345678 notify owner@example.org');
    err.code = 'E_TEST';

    const out = redactForLog({
      circular,
      deep,
      withThrowingGetter,
      bigArr,
      bigObj,
      err,
      date: new Date('2026-01-02T03:04:05.000Z'),
      badDate: new Date('invalid'),
      buf: Buffer.from('hello'),
      re: /abc/i,
      big: 42n,
      fn: () => {},
      nan: Number.NaN,
    });

    assert.equal(out.circular.self, '[Circular]');
    assert.equal(out.deep.child.child.child.child.child, '[MaxDepth]');
    assert.equal(out.withThrowingGetter.safe, 'ok');
    assert.equal(out.withThrowingGetter.boom, '[Unreadable]');
    assert.equal(out.bigArr.length, 51);
    assert.equal(out.bigArr[50], '[+5 truncated]');
    assert.equal(out.bigObj._truncatedKeys, 5);
    assert.equal(out.err.name, 'Error');
    assert.equal(out.err.code, 'E_TEST');
    assert.equal(out.err.message.includes('secret12345678'), false);
    assert.equal(out.err.message.includes('owner@example.org'), false);
    assert.match(out.err.message, /\[REDACTED_EMAIL\]/);
    assert.equal(out.date, '2026-01-02T03:04:05.000Z');
    assert.equal(out.badDate, 'Invalid Date');
    assert.equal(out.buf, '[Buffer length=5]');
    assert.equal(out.re, '/abc/i');
    assert.equal(out.big, '42');
    assert.equal(out.fn, '[function]');
    assert.equal(out.nan, 'NaN');
  });

  it('never throws even when console sinks throw or payload properties throw', () => {
    console.log = () => {
      throw new Error('stdout broken');
    };
    console.error = () => {
      throw new Error('stderr broken');
    };

    const hostilePayload = {};
    Object.defineProperty(hostilePayload, 'level', {
      get() {
        throw new Error('level boom');
      },
    });

    const logger = createJobLogger({ job: 'testJob' });
    assert.doesNotThrow(() => logJobEvent(hostilePayload));
    assert.doesNotThrow(() => logger.info('evt', 'msg', { meta: hostilePayload }));
    assert.doesNotThrow(() => logger.error('evt', 'msg', { meta: [1, 2, 3] }));
  });
});
