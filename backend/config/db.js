const mongoose = require('mongoose');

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
    console.error(`MongoDB runtime error: ${err.message}`);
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
  if (!/^mongodb(\+srv)?:\/\//i.test(trimmed)) {
    throw new Error('MONGODB_URI must start with mongodb:// or mongodb+srv://');
  }

  let dbName = '';
  try {
    const parsed = new URL(trimmed);
    dbName = parsed.pathname.replace(/^\/+/, '');
  } catch {
    // Multi-host mongodb:// replica-set URIs may fail WHATWG URL parsing.
    if (/^mongodb\+srv:\/\//i.test(trimmed)) {
      throw new Error('MONGODB_URI is not a valid mongodb+srv:// URL');
    }
    const withoutScheme = trimmed.slice('mongodb://'.length);
    const queryIdx = withoutScheme.indexOf('?');
    const pathAndHost = queryIdx === -1 ? withoutScheme : withoutScheme.slice(0, queryIdx);
    const slashIdx = pathAndHost.indexOf('/');
    if (slashIdx !== -1) {
      dbName = pathAndHost.slice(slashIdx + 1).replace(/^\/+/, '');
    }
  }

  if (!dbName) {
    console.warn(
      'WARNING: MONGODB_URI does not specify a database name; MongoDB will default to the "test" database.'
    );
  }

  attachListeners();

  const conn = await mongoose.connect(trimmed, {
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
