const mongoose = require('mongoose');
const { redactSecretPatterns } = require('../middleware/security');

// Keep strictQuery enabled. Do NOT enable global sanitizeFilter here: in Mongoose 8 it
// wraps trusted server-side operators ($lt, $in, $lte, $or) used by quota, lockout, and
// lease queries. Untrusted `$`, `.`, and prototype keys are rejected globally (including
// post-Multer on /analyze) by rejectDangerousKeys, and controllers build typed filters only.
mongoose.set('strictQuery', true);

let listenersAttached = false;

const STATE_MAP = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

function getDbStatus() {
  const state = mongoose.connection.readyState;
  return STATE_MAP[state] || 'disconnected';
}

function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('error', (err) => {
    console.error(`MongoDB runtime error: ${redactSecretPatterns(err?.message || String(err))}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected');
  });

  mongoose.connection.on('reconnected', () => {
    console.log('MongoDB reconnected');
  });
}

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri || typeof uri !== 'string' || !uri.trim()) {
    throw new Error('MONGODB_URI environment variable is missing or empty');
  }

  const trimmed = uri.trim();
  if (/^["'].*["']$/.test(trimmed)) {
    throw new Error(
      'MONGODB_URI must not be wrapped in quotes. Paste the raw mongodb+srv:// or mongodb:// URI.'
    );
  }
  if (!/^mongodb(\+srv)?:\/\//i.test(trimmed)) {
    throw new Error('MONGODB_URI must start with mongodb:// or mongodb+srv://');
  }

  const isProd = process.env.NODE_ENV === 'production';
  const isSrv = /^mongodb\+srv:\/\//i.test(trimmed);

  let dbName = '';
  let hostsPart = '';
  let queryPart = '';
  try {
    const parsed = new URL(trimmed);
    dbName = parsed.pathname.replace(/^\/+/, '');
    hostsPart = parsed.hostname || '';
    queryPart = parsed.search || '';
  } catch {
    // Multi-host mongodb:// replica-set URIs may fail WHATWG URL parsing.
    if (isSrv) {
      throw new Error(
        'MONGODB_URI is not a valid mongodb+srv:// URL (URL-encode special characters in the password).'
      );
    }
    const withoutScheme = trimmed.slice('mongodb://'.length);
    const queryIdx = withoutScheme.indexOf('?');
    const pathAndHost = queryIdx === -1 ? withoutScheme : withoutScheme.slice(0, queryIdx);
    queryPart = queryIdx === -1 ? '' : withoutScheme.slice(queryIdx);
    const atIdx = pathAndHost.lastIndexOf('@');
    const hostAndPath = atIdx === -1 ? pathAndHost : pathAndHost.slice(atIdx + 1);
    const slashIdx = hostAndPath.indexOf('/');
    hostsPart = slashIdx === -1 ? hostAndPath : hostAndPath.slice(0, slashIdx);
    if (slashIdx !== -1) {
      dbName = hostAndPath.slice(slashIdx + 1).replace(/^\/+/, '');
    }
  }

  if (isProd) {
    const hostEntries = hostsPart
      .split(',')
      .map((entry) => {
        const trimmedEntry = entry.trim();
        const ipv6Match = /^\[([^\]]+)\](?::\d+)?$/.exec(trimmedEntry);
        if (ipv6Match) return ipv6Match[1].toLowerCase();
        // Strip trailing :port only for single-colon host:port entries (preserve unbracketed IPv6)
        const colonCount = (trimmedEntry.match(/:/g) || []).length;
        const hostOnly = colonCount === 1 ? trimmedEntry.replace(/:\d+$/, '') : trimmedEntry;
        return hostOnly.toLowerCase();
      })
      .filter(Boolean);
    const allLocal =
      hostEntries.length > 0 &&
      hostEntries.every((h) => h === 'localhost' || h === '127.0.0.1' || h === '::1');
    const tlsDisabled = /(?:^|[?&])(?:tls|ssl)=false(?:&|$)/i.test(queryPart);
    const tlsEnabled = isSrv || /(?:^|[?&])(?:tls|ssl)=true(?:&|$)/i.test(queryPart);

    if (allLocal && process.env.RENDER === 'true') {
      throw new Error(
        'MONGODB_URI points to localhost, which is unavailable on Render. Set your MongoDB Atlas mongodb+srv:// connection string.'
      );
    }
    if (!allLocal && (tlsDisabled || !tlsEnabled)) {
      throw new Error(
        'MONGODB_URI must enforce TLS in production (use mongodb+srv:// or append tls=true).'
      );
    }
  }

  if (!dbName) {
    console.warn(
      'WARNING: MONGODB_URI does not specify a database name; MongoDB will default to the "test" database.'
    );
  }

  attachListeners();

  const conn = await mongoose.connect(trimmed, {
    maxPoolSize: 10,
    connectTimeoutMS: 10000,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });

  console.log(`MongoDB Connected: ${conn.connection.host}/${conn.connection.name}`);
  return conn;
};

const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
};

module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.disconnectDB = disconnectDB;
module.exports.getDbStatus = getDbStatus;
