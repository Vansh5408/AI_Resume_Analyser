'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  isEmailConfigured,
  getEmailConfigStatus,
  escapeHtml,
  sendEmail,
} = require('../../services/emailService');

const VALID_ENV = {
  BREVO_API_KEY: 'xkeysib-testkey1234567890',
  BREVO_SENDER_EMAIL: 'noreply@careerforge.example',
  BREVO_SENDER_NAME: 'AI CareerForge',
};

describe('emailService unit tests', () => {
  it('exposes non-secret config status without leaking api key or sender email', () => {
    const status = getEmailConfigStatus(VALID_ENV);
    assert.deepEqual(status, {
      provider: 'brevo',
      configured: true,
      hasApiKey: true,
      hasValidSenderEmail: true,
    });
    assert.equal(isEmailConfigured(VALID_ENV), true);

    const serialized = JSON.stringify(status);
    assert.equal(serialized.includes(VALID_ENV.BREVO_API_KEY), false);
    assert.equal(serialized.includes(VALID_ENV.BREVO_SENDER_EMAIL), false);

    assert.deepEqual(getEmailConfigStatus({}), {
      provider: 'brevo',
      configured: false,
      hasApiKey: false,
      hasValidSenderEmail: false,
    });
    assert.equal(isEmailConfigured({ BREVO_API_KEY: 'k', BREVO_SENDER_EMAIL: 'bad-email' }), false);
  });

  it('skips sending when unconfigured or sender email is invalid without calling fetch', async () => {
    let fetchCalls = 0;
    const fetchImpl = async () => {
      fetchCalls += 1;
      throw new Error('should not be called');
    };

    const noKey = await sendEmail({
      to: 'user@example.com',
      subject: 'Hello',
      textContent: 'Body',
      env: { BREVO_SENDER_EMAIL: 'noreply@example.com' },
      fetchImpl,
    });
    assert.deepEqual(noKey, { sent: false, skipped: true, reason: 'email_not_configured' });

    const badSender = await sendEmail({
      to: 'user@example.com',
      subject: 'Hello',
      textContent: 'Body',
      env: { BREVO_API_KEY: 'xkeysib-testkey1234567890', BREVO_SENDER_EMAIL: 'not-an-email' },
      fetchImpl,
    });
    assert.deepEqual(badSender, { sent: false, skipped: true, reason: 'email_not_configured' });
    assert.equal(fetchCalls, 0);
  });

  it('rejects invalid recipient, subject, or empty content without calling fetch', async () => {
    let fetchCalls = 0;
    const fetchImpl = async () => {
      fetchCalls += 1;
      throw new Error('should not be called');
    };

    const badTo = await sendEmail({
      to: 'invalid-address',
      subject: 'Hi',
      textContent: 'Body',
      env: VALID_ENV,
      fetchImpl,
    });
    assert.equal(badTo.reason, 'invalid_recipient');
    assert.equal(badTo.retryable, false);

    const badSubject = await sendEmail({
      to: 'user@example.com',
      subject: '   \n\t  ',
      textContent: 'Body',
      env: VALID_ENV,
      fetchImpl,
    });
    assert.equal(badSubject.reason, 'invalid_subject');
    assert.equal(badSubject.retryable, false);

    const badContent = await sendEmail({
      to: 'user@example.com',
      subject: 'Hi',
      htmlContent: '   ',
      textContent: '',
      env: VALID_ENV,
      fetchImpl,
    });
    assert.equal(badContent.reason, 'invalid_content');
    assert.equal(badContent.retryable, false);
    assert.equal(fetchCalls, 0);
  });

  it('sends a valid 201 request with Brevo headers, body, capped tags, and RFC 8058 headers', async () => {
    let capturedUrl = null;
    let capturedInit = null;

    const fetchImpl = async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return {
        ok: true,
        status: 201,
        json: async () => ({ messageId: '<msg-123@brevo>' }),
      };
    };

    const unsubUrl = 'https://api.careerforge.example/api/auth/unsubscribe?token=abc.def';
    const result = await sendEmail({
      to: [{ email: 'jane@example.com', name: 'Jane\nDoe' }],
      subject: 'Daily\nDigest',
      htmlContent: '<p>Hello</p>',
      textContent: 'Hello',
      tags: ['t1', 't2', 't3', 't4', 't5', 't6'],
      unsubscribeUrl: unsubUrl,
      env: VALID_ENV,
      fetchImpl,
    });

    assert.deepEqual(result, {
      sent: true,
      skipped: false,
      messageId: '<msg-123@brevo>',
      statusCode: 201,
    });

    assert.equal(capturedUrl, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(capturedInit.method, 'POST');
    assert.equal(capturedInit.headers.accept, 'application/json');
    assert.equal(capturedInit.headers['content-type'], 'application/json');
    assert.equal(capturedInit.headers['api-key'], VALID_ENV.BREVO_API_KEY);
    assert.ok(capturedInit.signal instanceof AbortSignal);

    const body = JSON.parse(capturedInit.body);
    assert.deepEqual(body.sender, {
      email: VALID_ENV.BREVO_SENDER_EMAIL,
      name: VALID_ENV.BREVO_SENDER_NAME,
    });
    assert.deepEqual(body.to, [{ email: 'jane@example.com', name: 'Jane Doe' }]);
    assert.equal(body.subject, 'Daily Digest');
    assert.equal(body.htmlContent, '<p>Hello</p>');
    assert.equal(body.textContent, 'Hello');
    assert.deepEqual(body.tags, ['t1', 't2', 't3', 't4', 't5']);
    assert.deepEqual(body.headers, {
      'List-Unsubscribe': `<${unsubUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });

    // Rejects unsafe unsubscribe URL protocol
    await sendEmail({
      to: 'jane@example.com',
      subject: 'Test',
      textContent: 'Hi',
      unsubscribeUrl: 'javascript:alert(1)',
      env: VALID_ENV,
      fetchImpl,
    });
    const bodyWithoutUnsub = JSON.parse(capturedInit.body);
    assert.equal(bodyWithoutUnsub.headers, undefined);
  });

  it('classifies HTTP 429 and 503 as retryable and redacts key and emails from provider error', async () => {
    for (const status of [429, 503]) {
      const result = await sendEmail({
        to: 'recipient@example.com',
        subject: 'Reminder',
        textContent: 'Hello',
        env: VALID_ENV,
        fetchImpl: async () => ({
          ok: false,
          status,
          text: async () =>
            `Rejected key ${VALID_ENV.BREVO_API_KEY} sender ${VALID_ENV.BREVO_SENDER_EMAIL} to recipient@example.com cc other@example.com`,
        }),
      });

      assert.equal(result.sent, false);
      assert.equal(result.skipped, false);
      assert.equal(result.reason, 'provider_error');
      assert.equal(result.statusCode, status);
      assert.equal(result.retryable, true);
      assert.equal(result.error.includes(VALID_ENV.BREVO_API_KEY), false);
      assert.equal(result.error.includes(VALID_ENV.BREVO_SENDER_EMAIL), false);
      assert.equal(result.error.includes('recipient@example.com'), false);
      assert.equal(result.error.includes('other@example.com'), false);
      assert.match(result.error, /\[REDACTED\]/);
      assert.match(result.error, /\[REDACTED_EMAIL\]/);
    }
  });

  it('classifies HTTP 400 as non-retryable provider_error', async () => {
    const result = await sendEmail({
      to: 'recipient@example.com',
      subject: 'Reminder',
      textContent: 'Hello',
      env: VALID_ENV,
      fetchImpl: async () => ({
        ok: false,
        status: 400,
        text: async () => `Bad payload for recipient@example.com with ${VALID_ENV.BREVO_API_KEY}`,
      }),
    });

    assert.equal(result.sent, false);
    assert.equal(result.reason, 'provider_error');
    assert.equal(result.statusCode, 400);
    assert.equal(result.retryable, false);
    assert.equal(result.error.includes('recipient@example.com'), false);
    assert.equal(result.error.includes(VALID_ENV.BREVO_API_KEY), false);
  });

  it('handles timeout, network errors, and missing fetchImpl as retryable failures', async () => {
    const timeoutResult = await sendEmail({
      to: 'user@example.com',
      subject: 'Test',
      textContent: 'Body',
      env: VALID_ENV,
      fetchImpl: async () => {
        const err = new Error('timed out');
        err.name = 'TimeoutError';
        throw err;
      },
    });
    assert.deepEqual(timeoutResult, {
      sent: false,
      skipped: false,
      reason: 'timeout',
      retryable: true,
    });

    const netResult = await sendEmail({
      to: 'user@example.com',
      subject: 'Test',
      textContent: 'Body',
      env: VALID_ENV,
      fetchImpl: async () => {
        throw new TypeError('fetch failed');
      },
    });
    assert.deepEqual(netResult, {
      sent: false,
      skipped: false,
      reason: 'network_error',
      retryable: true,
    });

    const missingFetch = await sendEmail({
      to: 'user@example.com',
      subject: 'Test',
      textContent: 'Body',
      env: VALID_ENV,
      fetchImpl: null,
    });
    assert.deepEqual(missingFetch, {
      sent: false,
      skipped: false,
      reason: 'network_error',
      retryable: true,
    });
  });

  it('escapes HTML special characters safely', () => {
    assert.equal(
      escapeHtml('<script>alert("x" & \'y\')</script>'),
      '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
    );
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
  });
});
