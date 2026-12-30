'use strict';

const crypto = require('crypto');
const http = require('http');

const TEST_DB_NAME = 'ai-careerforge-test';
const TEST_MONGODB_URI = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}`;

function applyTestEnv(overrides = {}) {
  const defaults = {
    NODE_ENV: 'test',
    MONGODB_URI: TEST_MONGODB_URI,
    JWT_SECRET: crypto.randomBytes(48).toString('hex'),
    JWT_ISSUER: 'ai-careerforge-api',
    JWT_AUDIENCE: 'ai-careerforge-client',
    JWT_EXPIRES_IN: '1h',
    FRONTEND_URL: 'http://localhost:5173',
    TRUST_PROXY: 'false',
    DAILY_AI_LIMIT: '60',
    AI_RATE_LIMIT_MAX: '150',
    OPENAI_API_KEY: '',
    AI_USER_HASH_SALT: crypto.randomBytes(16).toString('hex'),
  };

  for (const [key, value] of Object.entries(defaults)) {
    if (overrides[key] !== undefined) {
      process.env[key] = String(overrides[key]);
    } else if (!process.env[key]) {
      process.env[key] = String(value);
    }
  }
  for (const [key, value] of Object.entries(overrides)) {
    process.env[key] = String(value);
  }
}

function escapePdfString(input) {
  return String(input || '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r?\n/g, ' ');
}

/**
 * Generates a valid minimal single-page PDF 1.4 buffer with extractable text.
 * Supports multiple lines for realistic resume content parsing.
 */
function createMinimalPdf(linesOrText, version = '1.4') {
  const lines = Array.isArray(linesOrText)
    ? linesOrText
    : String(linesOrText || '').split(/\r?\n/);

  const streamCommands = ['BT', '/F1 11 Tf', '50 750 Td', '14 TL'];
  lines.forEach((line, idx) => {
    const safe = escapePdfString(line);
    if (idx === 0) {
      streamCommands.push(`(${safe}) Tj`);
    } else {
      streamCommands.push(`T* (${safe}) Tj`);
    }
  });
  streamCommands.push('ET');
  const contentStream = streamCommands.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  const chunks = [`%PDF-${version}\n%\xE2\xE3\xCF\xD3\n`];
  const offsets = [0];
  let cursor = Buffer.byteLength(chunks[0], 'latin1');

  for (const obj of objects) {
    offsets.push(cursor);
    chunks.push(obj);
    cursor += Buffer.byteLength(obj, 'utf8');
  }

  const xrefOffset = cursor;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer =
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;

  chunks.push(xref, trailer);
  return Buffer.from(chunks.join(''), 'latin1');
}

const SAMPLE_RESUME_TEXT = [
  'Jane Doe',
  'jane.doe@example.com | +1 555-234-5678 | https://github.com/janedoe | https://linkedin.com/in/janedoe',
  'Professional Summary',
  'Full Stack Developer with 4 years building React, Node.js, TypeScript, and MongoDB web platforms.',
  'Experience',
  '- Architected scalable REST APIs using Express and Node.js serving 50,000 users with 99.9% uptime.',
  '- Engineered accessible React and TypeScript dashboards reducing page load latency by 42%.',
  '- Automated CI/CD pipelines with Docker and GitHub Actions, lowering deployment time by 60%.',
  '- Mentored 3 junior engineers and led weekly code reviews across backend and frontend teams.',
  'Skills',
  'JavaScript, TypeScript, React, Node.js, Express, MongoDB, PostgreSQL, Docker, REST APIs, CI/CD, Git',
  'Projects',
  '- Built Career Analytics platform with Chart.js and MongoDB aggregations handling 25,000 requests.',
  'Education',
  'B.S. Computer Science, State University',
  'Certifications',
  'AWS Certified Developer Associate',
];

const SAMPLE_JD =
  'We are seeking a Full Stack Developer skilled in React, TypeScript, Node.js, Express, MongoDB, REST APIs, Docker, CI/CD, Kubernetes, GraphQL, Redis, and automated testing to build reliable SaaS applications.';

async function connectTestDb() {
  const mongoose = require('mongoose');
  const { connectDB } = require('../../config/db');
  await connectDB();
  if (mongoose.connection.name !== TEST_DB_NAME) {
    throw new Error(`Refusing to run tests against non-test DB: ${mongoose.connection.name}`);
  }
  return mongoose;
}

async function clearTestCollections(mongoose) {
  if (mongoose.connection.name !== TEST_DB_NAME) {
    throw new Error(`Refusing to clear non-test DB: ${mongoose.connection.name}`);
  }
  const collections = await mongoose.connection.db.collections();
  for (const collection of collections) {
    await collection.deleteMany({});
  }
}

async function dropAndDisconnectTestDb(mongoose) {
  if (!mongoose || mongoose.connection.readyState === 0) return;
  if (mongoose.connection.name !== TEST_DB_NAME) {
    throw new Error(`Refusing to drop non-test DB: ${mongoose.connection.name}`);
  }
  await mongoose.connection.dropDatabase();
  const { disconnectDB } = require('../../config/db');
  await disconnectDB();
}

async function startTestApp(app) {
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', (err) => (err ? reject(err) : resolve()));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const close = () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
  return { server, baseUrl, close };
}

function buildMultipartBody({ fields = {}, files = [] }) {
  const boundary = `----CareerForgeTestBoundary${crypto.randomBytes(8).toString('hex')}`;
  const parts = [];

  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="${name}"\r\n\r\n` +
          `${value}\r\n`,
        'utf8'
      )
    );
  }

  for (const file of files) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="${file.fieldName || 'resume'}"; filename="${file.filename || 'resume.pdf'}"\r\n` +
          `Content-Type: ${file.contentType || 'application/pdf'}\r\n\r\n`,
        'utf8'
      )
    );
    parts.push(Buffer.isBuffer(file.buffer) ? file.buffer : Buffer.from(file.buffer || ''));
    parts.push(Buffer.from('\r\n', 'utf8'));
  }

  parts.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(parts),
  };
}

async function registerAndLogin(baseUrl, overrides = {}) {
  const email = overrides.email || `qa-${crypto.randomBytes(6).toString('hex')}@example.com`;
  const password = overrides.password || 'StrongPass#2026!';
  const name = overrides.name || 'QA Tester';
  const payload = {
    name,
    email,
    password,
    ...(overrides.targetRole !== undefined ? { targetRole: overrides.targetRole } : {}),
    ...(overrides.experienceLevel !== undefined ? { experienceLevel: overrides.experienceLevel } : {}),
    ...(overrides.role !== undefined ? { role: overrides.role } : {}),
  };

  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  return { res, json, email, password };
}

module.exports = {
  TEST_DB_NAME,
  TEST_MONGODB_URI,
  SAMPLE_RESUME_TEXT,
  SAMPLE_JD,
  applyTestEnv,
  createMinimalPdf,
  connectTestDb,
  clearTestCollections,
  dropAndDisconnectTestDb,
  startTestApp,
  buildMultipartBody,
  registerAndLogin,
};
