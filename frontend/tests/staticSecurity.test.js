import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(__dirname, '..');
const SRC_ROOT = path.join(FRONTEND_ROOT, 'src');

async function walkFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(full)));
    } else if (/\.(jsx?|tsx?|css|html)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe('frontend static security & regression checks', () => {
  it('contains zero dangerous DOM execution sinks or unsafe target="_blank" links', async () => {
    const files = await walkFiles(SRC_ROOT);
    const forbidden = [
      /dangerouslySetInnerHTML/,
      /\.innerHTML\s*=/,
      /\.outerHTML\s*=/,
      /document\.write\s*\(/,
      /\beval\s*\(/,
      /\bnew\s+Function\s*\(/,
      /javascript:/i,
    ];

    for (const file of files) {
      const content = await fs.readFile(file, 'utf8');
      for (const rx of forbidden) {
        assert.equal(rx.test(content), false, `Forbidden pattern ${rx} found in ${file}`);
      }
      const blankMatches = content.match(/<a[^>]*target=["']_blank["'][^>]*>/gi) || [];
      for (const tag of blankMatches) {
        assert.match(tag, /rel=["'][^"']*noopener[^"']*noreferrer[^"']*["']/i, `Unsafe target="_blank" in ${file}`);
      }
    }
  });

  it('configures strict security headers in vercel.json and removes inline scripts from dist/index.html', async () => {
    const vercel = JSON.parse(await fs.readFile(path.join(FRONTEND_ROOT, 'vercel.json'), 'utf8'));
    const allHeaders = (vercel.headers || []).find((h) => h.source === '/(.*)');
    assert.ok(allHeaders, 'expected /(.*) header rule in vercel.json');
    const map = new Map(allHeaders.headers.map((h) => [h.key.toLowerCase(), h.value]));

    const csp = map.get('content-security-policy') || '';
    assert.match(csp, /script-src 'self'(?!\s*'unsafe-inline')/);
    assert.match(csp, /connect-src 'self' https:\/\/ai-resume-analyser-3ti8\.onrender\.com(?:;|$)/);
    assert.equal(csp.includes('ai-careerforge-api.onrender.com'), false);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(map.get('x-content-type-options'), 'nosniff');
    assert.equal(map.get('x-frame-options'), 'DENY');
    assert.equal(map.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(map.get('permissions-policy') || '', /microphone=\(self\)/);

    const distHtml = await fs.readFile(path.join(FRONTEND_ROOT, 'dist', 'index.html'), 'utf8');
    const scriptTags = distHtml.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
    for (const tag of scriptTags) {
      assert.match(tag, /\bsrc=/i, `Unexpected inline <script> in dist/index.html: ${tag.slice(0, 80)}`);
    }
    assert.match(distHtml, /src="\/theme-init\.js"/);
    const themeInitStat = await fs.stat(path.join(FRONTEND_ROOT, 'dist', 'theme-init.js'));
    assert.ok(themeInitStat.size > 0);
  });

  it('keeps Phase 2 functional bug fixes in Profile, ResumeAnalyzer, and ResumeRescorePanel', async () => {
    const profile = await fs.readFile(path.join(SRC_ROOT, 'pages', 'Profile.jsx'), 'utf8');
    assert.equal(/targetRole:\s*targetRole\s*\|\|\s*null/.test(profile), false);
    assert.equal(/experienceLevel:\s*experienceLevel\s*\|\|\s*null/.test(profile), false);
    assert.match(profile, /targetRole:\s*targetRole\s*\|\|\s*''/);
    assert.match(profile, /experienceLevel:\s*experienceLevel\s*\|\|\s*''/);

    const analyzer = await fs.readFile(path.join(SRC_ROOT, 'pages', 'ResumeAnalyzer.jsx'), 'utf8');
    assert.match(analyzer, /key:\s*'keywordScore',\s*weight:\s*'40%'/);
    assert.match(analyzer, /key:\s*'formattingScore',\s*weight:\s*'15%'/);

    const rescore = await fs.readFile(path.join(SRC_ROOT, 'components', 'resume', 'ResumeRescorePanel.jsx'), 'utf8');
    assert.match(rescore, /maxLength=\{95000\}/);
    assert.equal(/maxLength=\{50000\}/.test(rescore), false);
  });
});
