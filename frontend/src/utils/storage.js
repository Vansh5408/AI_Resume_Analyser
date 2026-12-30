const TOKEN_KEY = 'token';
const JWT_SHAPE_REGEX = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function isValidStoredToken(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return false;
  return JWT_SHAPE_REGEX.test(trimmed);
}

export function getStoredToken() {
  try {
    const raw = window.localStorage.getItem(TOKEN_KEY);
    if (!isValidStoredToken(raw)) return null;
    return raw.trim();
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (isValidStoredToken(token)) {
      window.localStorage.setItem(TOKEN_KEY, token.trim());
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors (private mode / blocked storage)
  }
}

export function removeStoredToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export { TOKEN_KEY, isValidStoredToken };
