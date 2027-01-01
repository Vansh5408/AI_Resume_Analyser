import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import os from 'node:os';

import { getStoredToken, setStoredToken, removeStoredToken, isValidStoredToken } from '../src/utils/storage.js';
import { sanitizeFilename, escapeCsvCell } from '../src/utils/download.js';
import { copyTextToClipboard } from '../src/utils/clipboard.js';
import {
  formatSectionLabel,
  isValidObjectId,
  isValidEmail,
  isWeakPassword,
  getPasswordStrength,
  getUtf8ByteLength,
  clampScore,
  formatDuration,
  formatTimer,
} from '../src/constants/options.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VALID_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEyMyJ9.signature_segment';

function installMockStorage(storeMap = new Map(), { throwOnAccess = false } = {}) {
  const localStorage = {
    getItem(key) {
      if (throwOnAccess) throw new Error('blocked');
      return storeMap.has(key) ? storeMap.get(key) : null;
    },
    setItem(key, val) {
      if (throwOnAccess) throw new Error('blocked');
      storeMap.set(key, String(val));
    },
    removeItem(key) {
      if (throwOnAccess) throw new Error('blocked');
      storeMap.delete(key);
    },
  };
  globalThis.window = {
    localStorage,
    location: { origin: 'https://app.example.com' },
    dispatchEvent(evt) {
      globalThis.__lastWindowEvent = evt;
    },
  };
  globalThis.CustomEvent = class CustomEvent {
    constructor(type) {
      this.type = type;
    }
  };
  return storeMap;
}

describe('frontend utility unit tests', () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const origCustomEvent = globalThis.CustomEvent;

  afterEach(() => {
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
    if (origDocument === undefined) delete globalThis.document;
    else globalThis.document = origDocument;
    if (origNavigatorDesc) {
      Object.defineProperty(globalThis, 'navigator', origNavigatorDesc);
    } else {
      delete globalThis.navigator;
    }
    if (origCustomEvent === undefined) delete globalThis.CustomEvent;
    else globalThis.CustomEvent = origCustomEvent;
    delete globalThis.__lastWindowEvent;
    delete globalThis.__TEST_IMPORT_META_ENV__;
  });

  it('storage.js validates JWT shape and survives blocked localStorage', () => {
    const store = installMockStorage();
    assert.equal(isValidStoredToken(VALID_JWT), true);
    assert.equal(isValidStoredToken('null'), false);
    assert.equal(isValidStoredToken('undefined'), false);
    assert.equal(isValidStoredToken('not.a.valid token'), false);
    assert.equal(isValidStoredToken('only-two.parts'), false);

    setStoredToken(`  ${VALID_JWT}  `);
    assert.equal(getStoredToken(), VALID_JWT);
    setStoredToken('garbage');
    assert.equal(getStoredToken(), null);
    setStoredToken(VALID_JWT);
    removeStoredToken();
    assert.equal(store.size, 0);

    installMockStorage(new Map(), { throwOnAccess: true });
    assert.equal(getStoredToken(), null);
    assert.doesNotThrow(() => setStoredToken(VALID_JWT));
    assert.doesNotThrow(() => removeStoredToken());
  });

  it('download.js neutralizes CSV formula injection and sanitizes filenames including Windows reserved names', () => {
    assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
    assert.equal(escapeCsvCell('  +1+1'), "'  +1+1");
    assert.equal(escapeCsvCell('-100'), "'-100");
    assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(escapeCsvCell('safe, "quoted"'), '"safe, ""quoted"""');
    assert.equal(escapeCsvCell('=SUM(1,2)'), `"'=SUM(1,2)"`);

    assert.equal(sanitizeFilename('../../evil..report.csv'), 'evil.report.csv');
    assert.equal(sanitizeFilename('CON.txt'), 'file-CON.txt');
    assert.equal(sanitizeFilename('nul'), 'file-nul');
    assert.equal(sanitizeFilename('...'), 'export');
    const longJson = sanitizeFilename(`${'a'.repeat(64)}-analysis.json`);
    assert.ok(longJson.endsWith('.json') && longJson.length <= 64);
    assert.ok(sanitizeFilename('a'.repeat(120)).length <= 64);
  });

  it('clipboard.js falls back cleanly and removes textarea even when execCommand throws', async () => {
    assert.equal(await copyTextToClipboard(''), false);

    let removed = false;
    const fakeTextarea = {
      value: '',
      style: {},
      setAttribute() {},
      select() {},
      parentNode: {
        removeChild() {
          removed = true;
        },
      },
    };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          writeText: async () => {
            throw new Error('denied');
          },
        },
      },
    });
    globalThis.document = {
      createElement: () => fakeTextarea,
      body: { appendChild() {} },
      execCommand: () => {
        throw new Error('execCommand failed');
      },
    };

    const ok = await copyTextToClipboard('secret-free text');
    assert.equal(ok, false);
    assert.equal(removed, true);
  });

  it('options.js handles hasContact, Object.hasOwn prototype safety, ObjectIds, UTF-8 byte length, and formatting', () => {
    assert.equal(formatSectionLabel('hasContact'), 'Contact Info');
    assert.equal(formatSectionLabel('hasContactInfo'), 'Contact Info');
    assert.equal(formatSectionLabel('toString'), 'to String');
    assert.equal(formatSectionLabel('constructor'), 'constructor');
    assert.equal(typeof formatSectionLabel('__proto__'), 'string');

    assert.equal(isValidObjectId('507f1f77bcf86cd799439011'), true);
    assert.equal(isValidObjectId('bad-id'), false);
    assert.equal(isValidEmail('user@example.com'), true);
    assert.equal(isValidEmail('a@b.c'), false);
    assert.equal(isValidEmail('.lead@example.com'), false);
    assert.equal(isValidEmail('user@example..com'), false);
    assert.equal(isWeakPassword('password123'), true);
    assert.equal(isWeakPassword('aaaaaaaaaaaa'), true);
    assert.equal(isWeakPassword('StrongPass#2026'), false);
    assert.equal(getPasswordStrength('password123').score, 1);
    assert.equal(getPasswordStrength('aaaaaaaaaaaa').score, 1);
    assert.equal(getPasswordStrength('StrongPass#2026').score, 4);
    assert.equal(getUtf8ByteLength('é'.repeat(37)), 74);
    assert.equal(clampScore(150, 100), 100);
    assert.equal(clampScore(NaN, 100), 0);
    assert.equal(formatDuration(3660), '1h 1m');
    assert.equal(formatTimer(65), '01:05');
  });

  it('api.js validates VITE_API_URL, scopes Authorization header, skips auth paths on 401, and redacts 500 messages', async () => {
    installMockStorage(new Map([['token', VALID_JWT]]));
    const apiPath = path.resolve(__dirname, '../src/services/api.js');
    const storageUrl = pathToFileURL(path.resolve(__dirname, '../src/utils/storage.js')).href;
    const axiosUrl = pathToFileURL(path.resolve(__dirname, '../node_modules/axios/index.js')).href;
    const source = await fs.readFile(apiPath, 'utf8');

    const loadApiWithEnv = async (envObj) => {
      globalThis.__TEST_IMPORT_META_ENV__ = envObj;
      const rewritten = source
        .replaceAll('import.meta.env', 'globalThis.__TEST_IMPORT_META_ENV__')
        .replace("'axios'", `'${axiosUrl}'`)
        .replace("'../utils/storage'", `'${storageUrl}'`);
      const tmpFile = path.join(os.tmpdir(), `cf-api-test-${Date.now()}-${Math.random().toString(16).slice(2)}.mjs`);
      await fs.writeFile(tmpFile, rewritten, 'utf8');
      try {
        return await import(pathToFileURL(tmpFile).href);
      } finally {
        await fs.unlink(tmpFile).catch(() => {});
      }
    };

    const errorLogs = [];
    const origConsoleError = console.error;
    console.error = (...args) => {
      errorLogs.push(args.map(String).join(' '));
    };
    try {
      const insecureProd = await loadApiWithEnv({ DEV: false, VITE_API_URL: 'http://evil.example.com/api' });
      assert.equal(insecureProd.default.defaults.baseURL, '/api');
      assert.equal(errorLogs.length, 1);
      assert.match(errorLogs[0], /\[api\] Invalid VITE_API_URL rejected; falling back to \/api\./);
      assert.ok(!errorLogs[0].includes('evil.example.com'));

      errorLogs.length = 0;
      const protoRel = await loadApiWithEnv({ DEV: false, VITE_API_URL: '//evil.example.com/api' });
      assert.equal(protoRel.default.defaults.baseURL, '/api');
      assert.equal(errorLogs.length, 1);
      assert.match(errorLogs[0], /\[api\] Invalid VITE_API_URL rejected; falling back to \/api\./);
      assert.ok(!errorLogs[0].includes('evil.example.com'));

      errorLogs.length = 0;
      const credsProd = await loadApiWithEnv({
        DEV: false,
        VITE_API_URL: 'https://user:supersecret@api.example.com/api',
      });
      assert.equal(credsProd.default.defaults.baseURL, '/api');
      assert.equal(errorLogs.length, 1);
      assert.match(errorLogs[0], /\[api\] Invalid VITE_API_URL rejected; falling back to \/api\./);
      assert.ok(!errorLogs[0].includes('supersecret'));
      assert.ok(!errorLogs[0].includes('api.example.com'));
    } finally {
      console.error = origConsoleError;
    }

    const originOnly = await loadApiWithEnv({ DEV: false, VITE_API_URL: 'https://ai-resume-analyser-rugb.onrender.com' });
    assert.equal(originOnly.default.defaults.baseURL, 'https://ai-resume-analyser-rugb.onrender.com/api');

    const originSlash = await loadApiWithEnv({ DEV: false, VITE_API_URL: 'https://ai-resume-analyser-rugb.onrender.com/' });
    assert.equal(originSlash.default.defaults.baseURL, 'https://ai-resume-analyser-rugb.onrender.com/api');

    const withApi = await loadApiWithEnv({ DEV: false, VITE_API_URL: 'https://ai-resume-analyser-rugb.onrender.com/api' });
    assert.equal(withApi.default.defaults.baseURL, 'https://ai-resume-analyser-rugb.onrender.com/api');
    assert.equal(
      originOnly.default.getUri({ url: '/auth/register' }),
      'https://ai-resume-analyser-rugb.onrender.com/api/auth/register'
    );
    assert.equal(
      withApi.default.getUri({ url: '/auth/register' }),
      'https://ai-resume-analyser-rugb.onrender.com/api/auth/register'
    );

    const goodProd = await loadApiWithEnv({ DEV: false, VITE_API_URL: 'https://api.example.com/api/' });
    const api = goodProd.default;
    assert.equal(api.defaults.baseURL, 'https://api.example.com/api');

    // Request interceptor attaches Bearer only for matching origin or relative path
    const reqHandler = api.interceptors.request.handlers[0].fulfilled;
    const relCfg = reqHandler({ url: '/resume/history', baseURL: api.defaults.baseURL, headers: {} });
    assert.equal(relCfg.headers.Authorization, `Bearer ${VALID_JWT}`);
    const evilCfg = reqHandler({ url: 'https://attacker.example/steal', baseURL: api.defaults.baseURL, headers: {} });
    assert.equal(evilCfg.headers.Authorization, undefined);
    const sameOriginCfg = reqHandler({ url: 'https://api.example.com/api/auth/me', baseURL: api.defaults.baseURL, headers: {} });
    assert.equal(sameOriginCfg.headers.Authorization, `Bearer ${VALID_JWT}`);

    // Response interceptor ignores 401 on relative /auth/login and same-origin /api/auth/login,
    // but clears token + dispatches event on same-origin /auth/login (outside /api), /apiv2/auth/login (boundary check), and /resume/history
    const resReject = api.interceptors.response.handlers[0].rejected;
    await assert.rejects(() =>
      resReject({ response: { status: 401 }, config: { url: '/auth/login', baseURL: api.defaults.baseURL } })
    );
    assert.equal(getStoredToken(), VALID_JWT);
    assert.equal(globalThis.__lastWindowEvent, undefined);

    await assert.rejects(() =>
      resReject({ response: { status: 401 }, config: { url: 'https://api.example.com/api/auth/login', baseURL: api.defaults.baseURL } })
    );
    assert.equal(getStoredToken(), VALID_JWT);
    assert.equal(globalThis.__lastWindowEvent, undefined);

    await assert.rejects(() =>
      resReject({ response: { status: 401 }, config: { url: 'https://api.example.com/auth/login', baseURL: api.defaults.baseURL } })
    );
    assert.equal(getStoredToken(), null);
    assert.equal(globalThis.__lastWindowEvent?.type, 'auth:unauthorized');

    setStoredToken(VALID_JWT);
    delete globalThis.__lastWindowEvent;
    await assert.rejects(() =>
      resReject({ response: { status: 401 }, config: { url: 'https://api.example.com/apiv2/auth/login', baseURL: api.defaults.baseURL } })
    );
    assert.equal(getStoredToken(), null);
    assert.equal(globalThis.__lastWindowEvent?.type, 'auth:unauthorized');

    setStoredToken(VALID_JWT);
    delete globalThis.__lastWindowEvent;
    await assert.rejects(() =>
      resReject({ response: { status: 401 }, config: { url: '/resume/history', baseURL: api.defaults.baseURL } })
    );
    assert.equal(getStoredToken(), null);
    assert.equal(globalThis.__lastWindowEvent?.type, 'auth:unauthorized');

    // Error message redaction on >= 500 and clamp on 400
    assert.equal(
      goodProd.getApiErrorMessage({ response: { status: 500, data: { message: 'stack trace secret' } } }, 'Fallback'),
      'Fallback'
    );
    assert.equal(
      goodProd.getApiErrorMessage({ response: { status: 400, data: { message: 'x'.repeat(500) } } }, 'Fallback').length,
      300
    );
    assert.match(
      goodProd.getApiErrorMessage({ response: { status: 405, data: '' } }, 'Fallback'),
      /VITE_API_URL/
    );
    assert.match(
      goodProd.getApiErrorMessage({ response: { status: 404, data: {} } }, 'Fallback'),
      /404/
    );
    assert.match(
      goodProd.getApiErrorMessage({ response: { status: 403, data: {} } }, 'Fallback'),
      /CORS/
    );
  });
});
