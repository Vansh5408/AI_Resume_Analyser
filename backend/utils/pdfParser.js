const pdfParse = require('pdf-parse');

/**
 * Extract text content from a PDF buffer
 */
async function extractTextFromPDF(pdfBuffer) {
  try {
    const data = await pdfParse(pdfBuffer);
    return data.text || '';
  } catch (error) {
    throw new Error('Failed to parse PDF: ' + error.message);
  }
}

module.exports = { extractTextFromPDF };
