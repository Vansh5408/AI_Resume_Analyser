'use strict';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { extractTextFromPDF } = require('../../utils/pdfParser');
const { createMinimalPdf, SAMPLE_RESUME_TEXT } = require('../helpers/testEnv');

describe('pdfParser unit tests', () => {
  const originalMax = process.env.PDF_MAX_CONCURRENCY;
  afterEach(() => {
    if (originalMax === undefined) delete process.env.PDF_MAX_CONCURRENCY;
    else process.env.PDF_MAX_CONCURRENCY = originalMax;
  });

  it('rejects empty buffers with EMPTY_PDF (400)', async () => {
    await assert.rejects(
      () => extractTextFromPDF(Buffer.alloc(0)),
      (err) => err.code === 'EMPTY_PDF' && err.statusCode === 400
    );
  });

  it('rejects non-PDF or %PDF-3.x magic headers with INVALID_PDF_MAGIC (400)', async () => {
    await assert.rejects(
      () => extractTextFromPDF(Buffer.from('hello world, pretending to be a pdf')),
      (err) => err.code === 'INVALID_PDF_MAGIC' && err.statusCode === 400
    );
    await assert.rejects(
      () => extractTextFromPDF(Buffer.from('%PDF-3.0\ncorrupt')),
      (err) => err.code === 'INVALID_PDF_MAGIC' && err.statusCode === 400
    );
  });

  it('rejects corrupt PDF content cleanly with PDF_PARSE_ERROR (400)', async () => {
    await assert.rejects(
      () => extractTextFromPDF(Buffer.from('%PDF-1.4\nnot valid pdf objects at all')),
      (err) => err.code === 'PDF_PARSE_ERROR' && err.statusCode === 400
    );
  });

  it('extracts text from a valid minimal PDF (including /JavaScript resume text)', async () => {
    const pdf = createMinimalPdf([
      ...SAMPLE_RESUME_TEXT,
      'Specialized in JavaScript /JavaScript frameworks and Node.js',
    ]);
    const text = await extractTextFromPDF(pdf);
    assert.ok(text.includes('Jane Doe'));
    assert.ok(text.includes('React'));
    assert.ok(text.includes('JavaScript'));
  });

  it('enforces PDF_MAX_CONCURRENCY=1 returning PDF_BUSY (503) and frees the slot afterward', async () => {
    process.env.PDF_MAX_CONCURRENCY = '1';
    const pdf = createMinimalPdf(SAMPLE_RESUME_TEXT);

    const p1 = extractTextFromPDF(pdf);
    const p2 = extractTextFromPDF(pdf);
    const results = await Promise.allSettled([p1, p2]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.code, 'PDF_BUSY');
    assert.equal(rejected[0].reason.statusCode, 503);
    assert.equal(rejected[0].reason.status, 503);

    // Slot must be released cleanly for subsequent requests
    const textAfter = await extractTextFromPDF(pdf);
    assert.ok(textAfter.includes('Jane Doe'));
  });
});
