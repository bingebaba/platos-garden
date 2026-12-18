import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const AUTH_FILE_NAME = '.studio-auth.json';
export const SESSION_COOKIE_NAME = 'pg_admin_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifyPassword(password, salt, expectedHash) {
  if (!password || !salt || !expectedHash) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export async function loadAuthConfig(rootDir) {
  const authPath = path.join(rootDir, AUTH_FILE_NAME);
  try {
    const raw = await fs.readFile(authPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveAdminCredentials(rootDir, username, password) {
  const cleanUser = String(username || '').trim();
  if (cleanUser.length < 2) {
    throw new Error('Username must be at least 2 characters.');
  }
  if (String(password || '').length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }

  const existing = await loadAuthConfig(rootDir);
  const { salt, hash } = hashPassword(password);
  const sessionSecret = existing?.sessionSecret || crypto.randomBytes(32).toString('hex');
  const record = {
    username: cleanUser,
    salt,
    hash,
    sessionSecret,
    updatedAt: new Date().toISOString()
  };

  const authPath = path.join(rootDir, AUTH_FILE_NAME);
  await fs.writeFile(authPath, JSON.stringify(record, null, 2), 'utf8');
  return record;
}

export function createSessionToken(authRecord) {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ u: authRecord.username, exp: expiresAt }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', authRecord.sessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token, authRecord) {
  if (!token || !authRecord?.sessionSecret) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', authRecord.sessionSecret)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (parsed.u !== authRecord.username) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader = '') {
  const cookies = {};
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) cookies[k] = decodeURIComponent(v);
  }
  return cookies;
}

export function isAuthenticatedRequest(req, authRecord) {
  if (!authRecord) return false;
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies[SESSION_COOKIE_NAME];
  return Boolean(verifySessionToken(token, authRecord));
}
