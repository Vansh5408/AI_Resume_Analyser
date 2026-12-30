const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { AppError, isPdfBuffer } = require('./constants');

const MAX_PDF_PAGES = 15;
const PARSE_TIMEOUT_MS = 15000;
const WORKER_OLD_GEN_LIMIT_MB = 256;

if (!isMainThread && workerData?.__pdfParserWorker) {
  (async () => {
    const origLog = console.log;
    const origWarn = console.warn;
    console.log = () => {};
    console.warn = () => {};
    try {
      const pdfParse = require('pdf-parse');
      const data = await pdfParse(workerData.pdfBytes, { max: workerData.maxPages });
      parentPort.postMessage({
        ok: true,
        text: typeof data?.text === 'string' ? data.text : '',
        numpages: typeof data?.numpages === 'number' ? data.numpages : 0,
      });
    } catch (error) {
      parentPort.postMessage({
        ok: false,
        name: typeof error?.name === 'string' ? error.name : '',
        message: typeof error?.message === 'string' ? error.message : '',
      });
    } finally {
      console.log = origLog;
      console.warn = origWarn;
    }
  })();
}

function mapPdfError(name, message) {
  const msg = String(message || '').toLowerCase();
  if (name === 'PasswordException' || msg.includes('password') || msg.includes('encrypted')) {
    return new AppError(
      'Password-protected PDFs are not supported. Please upload an unlocked PDF.',
      400,
      'ENCRYPTED_PDF'
    );
  }
  return new AppError(
    'Could not parse this PDF file. Please export it again as a standard text-based PDF.',
    400,
    'PDF_PARSE_ERROR'
  );
}

/**
 * Extract text content from a PDF buffer safely inside a worker thread.
 * Allows PARSE_TIMEOUT_MS to forcefully terminate synchronous pdf.js hangs
 * and bounds heap growth via worker resourceLimits.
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

  // Avoid cloning an entire shared Buffer pool slab (and keep byteOffset === 0 for pdf.js 1.10.100)
  const pdfBytes =
    pdfBuffer.byteOffset === 0 && pdfBuffer.byteLength === pdfBuffer.buffer.byteLength
      ? new Uint8Array(pdfBuffer.buffer, 0, pdfBuffer.byteLength)
      : Uint8Array.from(pdfBuffer);

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    let worker;

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (worker) {
        worker.terminate().catch(() => {});
      }
      if (err) reject(err);
      else resolve(value);
    };

    try {
      worker = new Worker(__filename, {
        workerData: {
          __pdfParserWorker: true,
          pdfBytes,
          maxPages: MAX_PDF_PAGES,
        },
        resourceLimits: {
          maxOldGenerationSizeMb: WORKER_OLD_GEN_LIMIT_MB,
        },
      });
    } catch (error) {
      finish(mapPdfError(error?.name, error?.message));
      return;
    }

    timer = setTimeout(() => {
      finish(new AppError('PDF parsing timed out. Try a simpler PDF.', 400, 'PDF_TIMEOUT'));
    }, PARSE_TIMEOUT_MS);

    worker.once('message', (result) => {
      if (result && result.ok) {
        finish(null, typeof result.text === 'string' ? result.text : '');
      } else {
        finish(mapPdfError(result?.name, result?.message));
      }
    });

    worker.once('error', (error) => {
      finish(mapPdfError(error?.name, error?.message));
    });

    worker.once('exit', (code) => {
      if (!settled) {
        if (code !== 0) {
          finish(mapPdfError('', `Worker exited with code ${code}`));
        } else {
          finish(mapPdfError('', 'PDF parser worker exited without returning a result'));
        }
      }
    });
  });
}

module.exports = { extractTextFromPDF };
