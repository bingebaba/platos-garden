import http from 'node:http';
import { exec, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AUTH_FILE_NAME,
  SESSION_COOKIE_NAME,
  createSessionToken,
  isAuthenticatedRequest,
  loadAuthConfig,
  saveAdminCredentials,
  verifyPassword
} from './auth.mjs';
import { buildSite, DEFAULT_ROOT_DIR, loadPages, loadWritings, RESERVED_PAGE_SLUGS } from './build.mjs';
import { slugify } from './markdown.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const portArg = process.argv.find((a) => a.startsWith('--port='));
const PORT = Number(portArg ? portArg.split('=')[1] : process.env.PORT || 4321);
const HOST = '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8'
};

// Simple in-memory brute-force throttle for local login
let failedAttempts = 0;
let lockedUntil = 0;

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

async function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Request body too large');
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function runGit(args) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd: rootDir,
      timeout: 30000
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (err) {
    return {
      ok: false,
      stdout: (err.stdout || '').toString().trim(),
      stderr: (err.stderr || err.message || '').toString().trim()
    };
  }
}

async function generateBrowserMarkdownBundle() {
  const src = await fs.readFile(path.join(rootDir, 'scripts', 'markdown.mjs'), 'utf8');
  const stripped = src.replace(/^export\s+/gm, '');
  return `(function (global) {\n${stripped}\n  global.PlatosMarkdown = {\n    escapeHtml: escapeHtml,\n    slugify: slugify,\n    parseTags: parseTags,\n    parseFrontmatter: parseFrontmatter,\n    serializeFrontmatter: serializeFrontmatter,\n    smartTypography: smartTypography,\n    estimateReadingTime: estimateReadingTime,\n    extractExcerpt: extractExcerpt,\n    renderMarkdown: renderMarkdown\n  };\n})(window);\n`;
}

function sessionCookieHeader(token, clear = false) {
  if (clear) {
    return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
  }
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${60 * 60 * 24 * 7}`;
}

function isValidMarkdownFileName(name = '') {
  return /^[a-z0-9][a-z0-9-]*\.md$/.test(String(name));
}

function isValidImageFileName(name = '') {
  return /^[a-z0-9][a-z0-9-]*\.(png|jpg|jpeg|webp|gif|svg)$/i.test(String(name));
}

await buildSite({ rootDir, includeDrafts: false });

let rebuildTimer = null;
const scheduleRebuild = () => {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(async () => {
    try {
      const info = await buildSite({ rootDir, includeDrafts: false });
      console.log(`[rebuild] Updated ${info.count} published essays.`);
    } catch (err) {
      console.error('[rebuild] Error:', err.message);
    }
  }, 120);
};

for (const watchTarget of ['writings', 'pages', 'src', 'site.config.json']) {
  const full = path.join(rootDir, watchTarget);
  if (fsSync.existsSync(full)) {
    fsSync.watch(full, { recursive: true }, scheduleRebuild);
  }
}

const distDir = path.join(rootDir, 'dist');
const adminDir = path.join(rootDir, 'admin');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = decodeURIComponent(url.pathname);
  const authRecord = await loadAuthConfig(rootDir);
  const authed = isAuthenticatedRequest(req, authRecord);

  // =========================================================================
  // Auth Endpoints (local only)
  // =========================================================================
  if (req.method === 'GET' && pathname === '/api/auth/status') {
    return sendJson(res, 200, {
      ok: true,
      configured: Boolean(authRecord),
      authenticated: authed
    });
  }

  if (req.method === 'POST' && pathname === '/api/auth/setup') {
    if (authRecord) {
      return sendJson(res, 409, { ok: false, error: 'Admin account is already configured.' });
    }
    try {
      const body = await readJsonBody(req);
      const saved = await saveAdminCredentials(rootDir, body.username, body.password);
      const token = createSessionToken(saved);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookieHeader(token) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/auth/login') {
    if (!authRecord) {
      return sendJson(res, 400, { ok: false, error: 'Admin login not initialized yet.' });
    }
    if (Date.now() < lockedUntil) {
      return sendJson(res, 429, { ok: false, error: 'Too many failed attempts. Wait 60 seconds.' });
    }
    try {
      const body = await readJsonBody(req);
      const userOk = String(body.username || '').trim() === authRecord.username;
      const passOk = verifyPassword(body.password, authRecord.salt, authRecord.hash);
      if (!userOk || !passOk) {
        failedAttempts += 1;
        if (failedAttempts >= 8) {
          lockedUntil = Date.now() + 60000;
          failedAttempts = 0;
        }
        return sendJson(res, 401, { ok: false, error: 'Invalid username or password.' });
      }
      failedAttempts = 0;
      const token = createSessionToken(authRecord);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookieHeader(token) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookieHeader('', true) });
  }

  // =========================================================================
  // Local Login & Protected Admin Studio Routes (NEVER in dist/)
  // =========================================================================
  if (req.method === 'GET' && (pathname === '/login' || pathname === '/login/')) {
    if (authed) return redirect(res, '/studio/');
    const html = await fs.readFile(path.join(adminDir, 'login.html'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return;
  }

  if (req.method === 'GET' && (pathname === '/studio' || pathname === '/studio/' || pathname === '/studio/index.html')) {
    if (!authed) return redirect(res, '/login');
    const html = await fs.readFile(path.join(adminDir, 'studio.html'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return;
  }

  if (req.method === 'GET' && pathname.startsWith('/admin-assets/')) {
    if (!authed) {
      res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Unauthorized');
      return;
    }
    const assetName = pathname.slice('/admin-assets/'.length);
    if (assetName === 'markdown.browser.js') {
      const bundle = await generateBrowserMarkdownBundle();
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(bundle);
      return;
    }
    if (assetName === 'studio.css' || assetName === 'studio.js') {
      const content = await fs.readFile(path.join(adminDir, assetName));
      const ext = path.extname(assetName);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext], 'Cache-Control': 'no-store' });
      res.end(content);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  // =========================================================================
  // Protected Studio APIs
  // =========================================================================
  if (pathname.startsWith('/api/')) {
    if (!authed) {
      return sendJson(res, 401, { ok: false, error: 'Authentication required.' });
    }

    if (req.method === 'GET' && pathname === '/api/essays') {
      try {
        const { essays, allTags } = await loadWritings(rootDir, { includeDrafts: true });
        return sendJson(res, 200, {
          ok: true,
          allTags: allTags.map((t) => ({ slug: t.slug, label: t.label, count: t.count })),
          essays: essays.map((e) => ({
            fileName: e.fileName,
            slug: e.slug,
            title: e.title,
            tags: e.tags,
            date: e.date,
            status: e.status,
            rawMarkdown: e.rawMarkdown
          }))
        });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === 'POST' && pathname === '/api/essays') {
      try {
        const body = await readJsonBody(req);
        const rawName = String(body.fileName || '').replace(/\.md$/i, '');
        const safeStem = slugify(rawName);
        const fileName = `${safeStem}.md`;
        const markdown = String(body.markdown || '');
        if (!markdown.trim()) {
          return sendJson(res, 400, { ok: false, error: 'Essay content cannot be empty.' });
        }

        const targetPath = path.join(rootDir, 'writings', fileName);
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, markdown, 'utf8');

        const original = String(body.originalFileName || '').trim();
        if (original && original !== fileName && isValidMarkdownFileName(original)) {
          await fs.rm(path.join(rootDir, 'writings', original), { force: true });
        }

        await buildSite({ rootDir: DEFAULT_ROOT_DIR, includeDrafts: false });
        return sendJson(res, 200, { ok: true, fileName, slug: safeStem });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/essays/')) {
      const targetName = pathname.slice('/api/essays/'.length);
      if (!isValidMarkdownFileName(targetName)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid essay filename.' });
      }
      try {
        await fs.rm(path.join(rootDir, 'writings', targetName), { force: true });
        await buildSite({ rootDir: DEFAULT_ROOT_DIR, includeDrafts: false });
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === 'GET' && pathname === '/api/config') {
      try {
        const config = JSON.parse(await fs.readFile(path.join(rootDir, 'site.config.json'), 'utf8'));
        return sendJson(res, 200, { ok: true, config });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === 'POST' && pathname === '/api/config') {
      try {
        const body = await readJsonBody(req);
        if (!body.config || typeof body.config !== 'object') {
          return sendJson(res, 400, { ok: false, error: 'Missing config payload.' });
        }
        const configPath = path.join(rootDir, 'site.config.json');
        const current = JSON.parse(await fs.readFile(configPath, 'utf8'));
        const next = {
          ...current,
          ...body.config,
          author: { ...(current.author || {}), ...(body.config.author || {}) },
          labels: { ...(current.labels || {}), ...(body.config.labels || {}) },
          layout: { ...(current.layout || {}), ...(body.config.layout || {}) }
        };
        await fs.writeFile(configPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
        await buildSite({ rootDir: DEFAULT_ROOT_DIR, includeDrafts: false });
        return sendJson(res, 200, { ok: true, config: next });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    // Custom Pages CRUD
    if (req.method === 'GET' && pathname === '/api/pages') {
      try {
        const pages = await loadPages(rootDir, { includeDrafts: true });
        return sendJson(res, 200, { ok: true, pages });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === 'POST' && pathname === '/api/pages') {
      try {
        const body = await readJsonBody(req);
        const rawName = String(body.fileName || '').replace(/\.md$/i, '');
        let safeStem = slugify(rawName);
        if (RESERVED_PAGE_SLUGS.has(safeStem)) {
          safeStem = `${safeStem}-page`;
        }
        const fileName = `${safeStem}.md`;
        const markdown = String(body.markdown || '');
        if (!markdown.trim()) {
          return sendJson(res, 400, { ok: false, error: 'Page content cannot be empty.' });
        }
        const targetPath = path.join(rootDir, 'pages', fileName);
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, markdown, 'utf8');

        const original = String(body.originalFileName || '').trim();
        if (original && original !== fileName && isValidMarkdownFileName(original)) {
          await fs.rm(path.join(rootDir, 'pages', original), { force: true });
        }

        await buildSite({ rootDir: DEFAULT_ROOT_DIR, includeDrafts: false });
        return sendJson(res, 200, { ok: true, fileName, slug: safeStem });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/pages/')) {
      const targetName = pathname.slice('/api/pages/'.length);
      if (!isValidMarkdownFileName(targetName)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid page filename.' });
      }
      try {
        await fs.rm(path.join(rootDir, 'pages', targetName), { force: true });
        await buildSite({ rootDir: DEFAULT_ROOT_DIR, includeDrafts: false });
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    // Media / Image Library CRUD
    if (req.method === 'GET' && pathname === '/api/media') {
      try {
        const imgDir = path.join(rootDir, 'writings', 'images');
        await fs.mkdir(imgDir, { recursive: true });
        const entries = await fs.readdir(imgDir, { withFileTypes: true });
        const images = [];
        for (const entry of entries) {
          if (!entry.isFile() || !isValidImageFileName(entry.name)) continue;
          const st = await fs.stat(path.join(imgDir, entry.name));
          images.push({
            fileName: entry.name,
            sizeBytes: st.size,
            url: `/images/${entry.name}`,
            essayMarkdown: `![${entry.name.replace(/\.[^.]+$/, '')}](../../images/${entry.name})`,
            pageMarkdown: `![${entry.name.replace(/\.[^.]+$/, '')}](../images/${entry.name})`
          });
        }
        images.sort((a, b) => a.fileName.localeCompare(b.fileName));
        return sendJson(res, 200, { ok: true, images });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === 'POST' && pathname === '/api/media') {
      try {
        const body = await readJsonBody(req, 10 * 1024 * 1024);
        const origName = String(body.fileName || '').trim();
        const extMatch = origName.match(/\.(png|jpg|jpeg|webp|gif|svg)$/i);
        if (!extMatch) {
          return sendJson(res, 400, { ok: false, error: 'Unsupported file type. Use PNG, JPG, WEBP, GIF, or SVG.' });
        }
        const ext = extMatch[0].toLowerCase();
        const stem = slugify(origName.slice(0, -ext.length));
        const safeName = `${stem}${ext}`;

        const rawData = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
        if (!rawData) {
          return sendJson(res, 400, { ok: false, error: 'No image data received.' });
        }
        const buf = Buffer.from(rawData, 'base64');
        if (buf.length > 6 * 1024 * 1024) {
          return sendJson(res, 400, { ok: false, error: 'Image file must be under 6 MB.' });
        }

        const imgDir = path.join(rootDir, 'writings', 'images');
        await fs.mkdir(imgDir, { recursive: true });
        await fs.writeFile(path.join(imgDir, safeName), buf);
        await buildSite({ rootDir: DEFAULT_ROOT_DIR, includeDrafts: false });

        return sendJson(res, 200, {
          ok: true,
          fileName: safeName,
          url: `/images/${safeName}`,
          essayMarkdown: `![${stem}](../../images/${safeName})`
        });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/media/')) {
      const targetName = pathname.slice('/api/media/'.length);
      if (!isValidImageFileName(targetName)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid image filename.' });
      }
      try {
        await fs.rm(path.join(rootDir, 'writings', 'images', targetName), { force: true });
        await buildSite({ rootDir: DEFAULT_ROOT_DIR, includeDrafts: false });
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === 'GET' && pathname === '/api/github/status') {
      const inside = await runGit(['rev-parse', '--is-inside-work-tree']);
      if (!inside.ok) {
        return sendJson(res, 200, {
          ok: true,
          initialized: false,
          branch: 'Not initialized',
          remoteUrl: '',
          statusText: 'Git repository is not initialized yet. Paste your GitHub repository URL below to connect.'
        });
      }
      const branch = await runGit(['branch', '--show-current']);
      const remote = await runGit(['remote', 'get-url', 'origin']);
      const status = await runGit(['status', '--short']);
      return sendJson(res, 200, {
        ok: true,
        initialized: true,
        branch: branch.stdout || 'main',
        remoteUrl: remote.ok ? remote.stdout : '',
        statusText: status.stdout || 'Working tree clean — everything is already pushed/committed.'
      });
    }

    if (req.method === 'POST' && pathname === '/api/github/remote') {
      try {
        const body = await readJsonBody(req);
        const remoteUrl = String(body.remoteUrl || '').trim();
        if (!/^(https:\/\/github\.com\/[^\s]+\.git|https:\/\/github\.com\/[^\s]+|git@github\.com:[^\s]+)$/i.test(remoteUrl)) {
          return sendJson(res, 400, { ok: false, error: 'Please enter a valid GitHub repository URL.' });
        }
        const inside = await runGit(['rev-parse', '--is-inside-work-tree']);
        if (!inside.ok) {
          const initRes = await runGit(['init', '-b', 'main']);
          if (!initRes.ok) {
            await runGit(['init']);
            await runGit(['branch', '-M', 'main']);
          }
        }
        const hasOrigin = await runGit(['remote', 'get-url', 'origin']);
        const remoteRes = hasOrigin.ok
          ? await runGit(['remote', 'set-url', 'origin', remoteUrl])
          : await runGit(['remote', 'add', 'origin', remoteUrl]);
        if (!remoteRes.ok) {
          return sendJson(res, 500, { ok: false, error: remoteRes.stderr || 'Failed to set GitHub remote.' });
        }
        return sendJson(res, 200, { ok: true, remoteUrl });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === 'POST' && pathname === '/api/github/publish') {
      try {
        const body = await readJsonBody(req);
        const message = String(body.message || "Update Plato's Garden").trim();

        const inside = await runGit(['rev-parse', '--is-inside-work-tree']);
        if (!inside.ok) {
          return sendJson(res, 400, { ok: false, error: 'Connect a GitHub repository first.' });
        }

        // Belt-and-suspenders check: never allow .studio-auth.json to be tracked
        const authFile = path.join(rootDir, AUTH_FILE_NAME);
        if (fsSync.existsSync(authFile)) {
          const ignored = await runGit(['check-ignore', AUTH_FILE_NAME]);
          if (!ignored.ok) {
            return sendJson(res, 500, {
              ok: false,
              error: `Safety abort: ${AUTH_FILE_NAME} is not ignored by .gitignore.`
            });
          }
        }

        const remote = await runGit(['remote', 'get-url', 'origin']);
        if (!remote.ok) {
          return sendJson(res, 400, { ok: false, error: 'No GitHub origin remote connected yet.' });
        }

        await runGit(['branch', '-M', 'main']);
        const addRes = await runGit(['add', '-A']);
        if (!addRes.ok) {
          return sendJson(res, 500, { ok: false, error: addRes.stderr || 'git add failed' });
        }

        const statusRes = await runGit(['status', '--porcelain']);
        let commitOut = 'No local changes to commit.';
        if (statusRes.stdout) {
          const commitRes = await runGit(['commit', '-m', message]);
          if (!commitRes.ok) {
            return sendJson(res, 500, { ok: false, error: commitRes.stderr || commitRes.stdout || 'git commit failed' });
          }
          commitOut = commitRes.stdout;
        }

        const pushRes = await runGit(['push', '-u', 'origin', 'main']);
        if (!pushRes.ok) {
          return sendJson(res, 500, {
            ok: false,
            error: `Push failed: ${pushRes.stderr || pushRes.stdout}\n\nMake sure you are signed into GitHub on this computer (or push from terminal once to complete GitHub sign-in).`
          });
        }

        return sendJson(res, 200, {
          ok: true,
          output: [commitOut, pushRes.stdout, pushRes.stderr].filter(Boolean).join('\n')
        });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    return sendJson(res, 404, { ok: false, error: 'API endpoint not found.' });
  }

  // =========================================================================
  // Public Static File Server (mirrors dist/ on GitHub Pages)
  // =========================================================================
  let relPath = pathname.replace(/^\/+/, '');
  if (!relPath || relPath.endsWith('/')) {
    relPath = path.join(relPath, 'index.html');
  }
  let targetFile = path.resolve(distDir, relPath);
  if (!targetFile.startsWith(distDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(targetFile);
    if (stat.isDirectory()) {
      targetFile = path.join(targetFile, 'index.html');
    }
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end("404 — Not Found in Plato's Garden");
    return;
  }

  try {
    const ext = path.extname(targetFile).toLowerCase();
    const content = await fs.readFile(targetFile);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 — Not Found');
  }
});

server.listen(PORT, HOST, () => {
  const studioUrl = `http://${HOST}:${PORT}/studio/`;
  console.log(`\n  Public preview:       http://${HOST}:${PORT}/`);
  console.log(`  Private Admin Studio: ${studioUrl}`);
  console.log(`  Press Ctrl+C to stop.\n`);
  if (process.argv.includes('--open') && process.platform === 'win32') {
    exec(`start "" "${studioUrl}"`);
  }
});
