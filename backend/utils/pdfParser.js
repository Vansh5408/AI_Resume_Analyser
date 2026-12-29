const pdfParse = require('pdf-parse');
const { AppError, isPdfBuffer } = require('./constants');

const MAX_PDF_PAGES = 15;
const PARSE_TIMEOUT_MS = 15000;

/**
 * Extract text content from a PDF buffer safely under Node 24+.
 * Converts pooled Node Buffers into a standalone Uint8Array to avoid
 * `bad XRef entry` errors in pdf-parse 1.1.x (bundled pdf.js 1.10.100).
 */
async function extractTextFromPDF(pdfBuffer) {
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) {
    throw new AppError('Uploaded PDF file is empty.', 400, 'EMPTY_PDF');
  }

  if (!isPdfBuffer(pdfBuffer)) {
    throw new AppError(
      'Invalid file content. Please upload a valid PDF document.',
      400,
      'INVALID_PDF_MAGIC'
    );
  }

  // Standalone Uint8Array guarantees byteOffset === 0 and exact byteLength
  const standaloneBytes = Uint8Array.from(pdfBuffer);

  let timer;
  try {
    const data = await Promise.race([
      pdfParse(standaloneBytes, { max: MAX_PDF_PAGES }),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new AppError('PDF parsing timed out. Try a simpler PDF.', 400, 'PDF_TIMEOUT')),
          PARSE_TIMEOUT_MS
        );
      }),
    ]);

    return typeof data?.text === 'string' ? data.text : '';
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    const msg = String(error?.message || '').toLowerCase();
    if (msg.includes('password') || msg.includes('encrypted')) {
      throw new AppError(
        'Password-protected PDFs are not supported. Please upload an unlocked PDF.',
        400,
        'ENCRYPTED_PDF'
      );
    }
    throw new AppError(
      'Could not parse this PDF file. Please export it again as a standard text-based PDF.',
      400,
      'PDF_PARSE_ERROR'
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}

module.exports = { extractTextFromPDF };
