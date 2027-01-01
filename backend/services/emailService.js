const { redactSecretPatterns } = require('../middleware/security');
const { isValidEmail, sanitizeSingleLine } = require('../utils/constants');

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const DEFAULT_SENDER_NAME = 'AI CareerForge';
const DEFAULT_TIMEOUT_MS = 10000;
const MIN_TIMEOUT_MS = 100;
const MAX_TIMEOUT_MS = 60000;
const MAX_TAGS = 5;
const EMAIL_ADDRESS_REGEX = /[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g;

/**
 * Escape untrusted text for safe insertion into HTML email templates.
 */
function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEmailCredentials(env = process.env) {
  const apiKey = typeof env?.BREVO_API_KEY === 'string' ? env.BREVO_API_KEY.trim() : '';
  const senderEmail =
    typeof env?.BREVO_SENDER_EMAIL === 'string' ? env.BREVO_SENDER_EMAIL.trim() : '';
  const senderName =
    sanitizeSingleLine(env?.BREVO_SENDER_NAME, 100) || DEFAULT_SENDER_NAME;
  const hasApiKey = apiKey.length > 0;
  const hasValidSenderEmail = isValidEmail(senderEmail);

  return {
    apiKey,
    senderEmail,
    senderName,
    hasApiKey,
    hasValidSenderEmail,
    configured: hasApiKey && hasValidSenderEmail,
  };
}

/**
 * Return non-secret configuration flags for the Brevo email provider.
 */
function getEmailConfigStatus(env = process.env) {
  const { configured, hasApiKey, hasValidSenderEmail } = getEmailCredentials(env);
  return {
    provider: 'brevo',
    configured,
    hasApiKey,
    hasValidSenderEmail,
  };
}

/**
 * Return whether Brevo API key and sender email are validly configured.
 */
function isEmailConfigured(env = process.env) {
  return getEmailConfigStatus(env).configured;
}

function normalizeRecipients(to) {
  const list = Array.isArray(to) ? to : [to];
  const normalized = [];

  for (const item of list) {
    if (typeof item === 'string') {
      const email = item.trim();
      if (!isValidEmail(email)) return null;
      normalized.push({ email });
    } else if (item && typeof item === 'object') {
      const email = typeof item.email === 'string' ? item.email.trim() : '';
      if (!isValidEmail(email)) return null;
      const name = sanitizeSingleLine(item.name, 100);
      normalized.push(name ? { email, name } : { email });
    } else {
      return null;
    }
  }

  return normalized.length > 0 ? normalized : null;
}

function normalizeUnsubscribeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\r\n<>]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function redactProviderError(rawText, secretsToStrip = []) {
  let clean = redactSecretPatterns(String(rawText ?? ''));
  for (const secret of secretsToStrip) {
    if (typeof secret === 'string' && secret.length > 0) {
      clean = clean.split(secret).join('[REDACTED]');
    }
  }
  clean = clean.replace(EMAIL_ADDRESS_REGEX, '[REDACTED_EMAIL]');
  return sanitizeSingleLine(clean, 240);
}

/**
 * Send a transactional email via Brevo REST API v3 using Node built-in fetch.
 * Returns skipped when not configured; never fakes sending or logs secrets/emails.
 */
async function sendEmail({
  to,
  subject,
  htmlContent,
  textContent,
  tags,
  unsubscribeUrl,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
  env = process.env,
} = {}) {
  const creds = getEmailCredentials(env);
  if (!creds.configured) {
    return {
      sent: false,
      skipped: true,
      reason: 'email_not_configured',
    };
  }

  const recipients = normalizeRecipients(to);
  if (!recipients) {
    return {
      sent: false,
      skipped: false,
      reason: 'invalid_recipient',
      retryable: false,
    };
  }

  const safeSubject = sanitizeSingleLine(subject, 200);
  if (!safeSubject) {
    return {
      sent: false,
      skipped: false,
      reason: 'invalid_subject',
      retryable: false,
    };
  }

  const safeHtml = typeof htmlContent === 'string' ? htmlContent : '';
  const safeText = typeof textContent === 'string' ? textContent : '';
  if (!safeHtml.trim() && !safeText.trim()) {
    return {
      sent: false,
      skipped: false,
      reason: 'invalid_content',
      retryable: false,
    };
  }

  if (typeof fetchImpl !== 'function') {
    return {
      sent: false,
      skipped: false,
      reason: 'network_error',
      retryable: true,
    };
  }

  const payload = {
    sender: {
      email: creds.senderEmail,
      name: creds.senderName,
    },
    to: recipients,
    subject: safeSubject,
  };

  if (safeHtml.trim()) payload.htmlContent = safeHtml;
  if (safeText.trim()) payload.textContent = safeText;

  if (Array.isArray(tags) && tags.length > 0) {
    const cleanTags = tags
      .map((tag) => sanitizeSingleLine(tag, 64))
      .filter(Boolean)
      .slice(0, MAX_TAGS);
    if (cleanTags.length > 0) {
      payload.tags = cleanTags;
    }
  }

  const safeUnsubscribeUrl = normalizeUnsubscribeUrl(unsubscribeUrl);
  if (safeUnsubscribeUrl) {
    payload.headers = {
      'List-Unsubscribe': `<${safeUnsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };
  }

  const safeTimeoutMs =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs)
      ? Math.max(MIN_TIMEOUT_MS, Math.min(MAX_TIMEOUT_MS, Math.round(timeoutMs)))
      : DEFAULT_TIMEOUT_MS;

  try {
    const response = await fetchImpl(BREVO_API_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': creds.apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(safeTimeoutMs),
    });

    if (response.ok) {
      let data = null;
      if (typeof response.json === 'function') {
        data = await response.json().catch(() => null);
      } else if (typeof response.text === 'function') {
        const text = await response.text().catch(() => '');
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = null;
        }
      }
      return {
        sent: true,
        skipped: false,
        messageId: typeof data?.messageId === 'string' ? data.messageId : null,
        statusCode: response.status,
      };
    }

    let rawError = '';
    if (typeof response.text === 'function') {
      rawError = await response.text().catch(() => '');
    } else if (typeof response.json === 'function') {
      const errJson = await response.json().catch(() => null);
      rawError = errJson ? JSON.stringify(errJson) : '';
    }

    const statusCode = response.status;
    const error = redactProviderError(rawError, [
      creds.apiKey,
      creds.senderEmail,
      ...recipients.map((r) => r.email),
    ]);

    return {
      sent: false,
      skipped: false,
      reason: 'provider_error',
      statusCode,
      retryable: statusCode === 429 || statusCode >= 500,
      ...(error ? { error } : {}),
    };
  } catch (err) {
    const isTimeout =
      err?.name === 'TimeoutError' ||
      err?.name === 'AbortError' ||
      err?.code === 'ABORT_ERR' ||
      err?.code === 'ETIMEDOUT';

    return {
      sent: false,
      skipped: false,
      reason: isTimeout ? 'timeout' : 'network_error',
      retryable: true,
    };
  }
}

module.exports = {
  isEmailConfigured,
  getEmailConfigStatus,
  escapeHtml,
  sendEmail,
};
