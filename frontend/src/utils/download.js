const MAX_FILENAME_LENGTH = 64;
const SAFE_EXT_REGEX = /(\.[a-zA-Z0-9]{1,8})$/;
const WINDOWS_RESERVED_NAME_REGEX = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;
const CSV_FORMULA_PREFIX_REGEX = /^[\s]*[=+\-@\t\r]/;

export function sanitizeFilename(name, fallback = 'export') {
  const normalized = String(name || fallback)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+|[.-]+$/g, '');

  if (!normalized) {
    return fallback;
  }

  const extMatch = normalized.match(SAFE_EXT_REGEX);
  const ext = extMatch ? extMatch[1] : '';
  let stem = ext ? normalized.slice(0, -ext.length) : normalized;
  stem = stem.replace(/[.-]+$/g, '');

  if (!stem) {
    return fallback;
  }
  if (WINDOWS_RESERVED_NAME_REGEX.test(stem)) {
    stem = `file-${stem}`;
  }

  const maxStemLen = Math.max(1, MAX_FILENAME_LENGTH - ext.length);
  stem = stem.slice(0, maxStemLen).replace(/[.-]+$/g, '') || fallback;

  const result = `${stem}${ext}`.slice(0, MAX_FILENAME_LENGTH).replace(/[.-]+$/g, '');
  return result || fallback;
}

export function triggerBlobDownload(blob, filename) {
  const safeName = sanitizeFilename(filename, 'download');
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', safeName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

export function downloadTextFile(content, filename, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  triggerBlobDownload(blob, filename);
}

export function escapeCsvCell(value) {
  const raw = String(value ?? '');
  const neutralized = CSV_FORMULA_PREFIX_REGEX.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
