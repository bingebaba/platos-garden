import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter, parseTags, renderMarkdown, slugify } from './markdown.mjs';
import {
  renderAboutPage,
  renderArchivePage,
  renderCustomPage,
  renderEssayPage,
  renderHomePage,
  renderRssFeed,
  renderSitemap,
  renderTagsPage
} from '../src/templates/layout.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');

export const RESERVED_PAGE_SLUGS = new Set([
  'assets',
  'essays',
  'tags',
  'archive',
  'about',
  'images',
  'studio',
  'login',
  'api',
  'admin-assets'
]);

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function copyDirIfExists(srcDir, destDir) {
  try {
    const stat = await fs.stat(srcDir);
    if (!stat.isDirectory()) return;
  } catch {
    return;
  }
  await ensureDir(destDir);
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const src = path.join(srcDir, entry.name);
    const dest = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      await copyDirIfExists(src, dest);
    } else if (entry.isFile()) {
      await fs.copyFile(src, dest);
    }
  }
}

export async function loadWritings(rootDir = DEFAULT_ROOT_DIR, { includeDrafts = false } = {}) {
  const configPath = path.join(rootDir, 'site.config.json');
  const configRaw = await fs.readFile(configPath, 'utf8');
  const config = JSON.parse(configRaw);

  const writingsDir = path.join(rootDir, 'writings');
  await ensureDir(writingsDir);
  const files = (await fs.readdir(writingsDir)).filter((f) => f.endsWith('.md'));

  const essays = [];
  const usedSlugs = new Set();

  for (const file of files) {
    const filePath = path.join(writingsDir, file);
    const raw = await fs.readFile(filePath, 'utf8');
    const { meta, content } = parseFrontmatter(raw);

    if (!includeDrafts && String(meta.status || '').toLowerCase() === 'draft') {
      continue;
    }

    const baseNameSlug = slugify(file.replace(/\.md$/i, ''));
    let slug = meta.slug ? slugify(meta.slug) : baseNameSlug;
    while (usedSlugs.has(slug)) {
      slug = `${slug}-2`;
    }
    usedSlugs.add(slug);

    const title = String(meta.title || file.replace(/\.md$/i, '')).trim();
    const tags = parseTags(meta.tags, meta.theme || meta.category || '');
    const rendered = renderMarkdown(content);
    const stat = await fs.stat(filePath);
    const fallbackDate = stat.mtime.toISOString().slice(0, 10);
    const date = String(meta.date || fallbackDate).slice(0, 10);

    essays.push({
      fileName: file,
      slug,
      title,
      subtitle: meta.subtitle ? String(meta.subtitle).trim() : '',
      tags,
      date,
      featured: Boolean(meta.featured),
      epigraph: meta.epigraph ? String(meta.epigraph).trim() : '',
      epigraphAuthor: meta.epigraphAuthor ? String(meta.epigraphAuthor).trim() : '',
      status: String(meta.status || 'published').toLowerCase(),
      readingLabel: meta.readingTime ? String(meta.readingTime).trim() : rendered.reading.label,
      words: rendered.reading.words,
      excerpt: rendered.excerpt,
      toc: rendered.toc,
      html: rendered.html,
      footnotesHtml: rendered.footnotesHtml,
      rawMarkdown: raw,
      bodyMarkdown: content
    });
  }

  essays.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.title.localeCompare(b.title);
  });

  const tagMap = new Map();
  for (const essay of essays) {
    for (const tag of essay.tags) {
      if (!tagMap.has(tag.slug)) {
        tagMap.set(tag.slug, { slug: tag.slug, label: tag.label, count: 0, essays: [] });
      }
      const entry = tagMap.get(tag.slug);
      entry.count += 1;
      entry.essays.push(essay);
    }
  }
  const allTags = Array.from(tagMap.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.slug.localeCompare(b.slug);
  });

  return { config, essays, allTags };
}

export async function loadPages(rootDir = DEFAULT_ROOT_DIR, { includeDrafts = false } = {}) {
  const pagesDir = path.join(rootDir, 'pages');
  await ensureDir(pagesDir);
  const files = (await fs.readdir(pagesDir)).filter((f) => f.endsWith('.md'));

  const pages = [];
  const usedSlugs = new Set(RESERVED_PAGE_SLUGS);

  for (const file of files) {
    const filePath = path.join(pagesDir, file);
    const raw = await fs.readFile(filePath, 'utf8');
    const { meta, content } = parseFrontmatter(raw);

    if (!includeDrafts && String(meta.status || '').toLowerCase() === 'draft') {
      continue;
    }

    let slug = slugify(meta.slug || file.replace(/\.md$/i, ''));
    if (RESERVED_PAGE_SLUGS.has(slug)) {
      slug = `${slug}-page`;
    }
    while (usedSlugs.has(slug)) {
      slug = `${slug}-2`;
    }
    usedSlugs.add(slug);

    const rendered = renderMarkdown(content, { dropcap: false });
    pages.push({
      fileName: file,
      slug,
      title: String(meta.title || file.replace(/\.md$/i, '')).trim(),
      subtitle: meta.subtitle ? String(meta.subtitle).trim() : '',
      kicker: meta.kicker ? String(meta.kicker).trim() : '',
      status: String(meta.status || 'published').toLowerCase(),
      html: rendered.html,
      footnotesHtml: rendered.footnotesHtml,
      excerpt: rendered.excerpt,
      rawMarkdown: raw
    });
  }

  pages.sort((a, b) => a.title.localeCompare(b.title));
  return pages;
}

/**
 * Generates the pure public static site into dist/.
 * Intentionally excludes any Studio, Login, or Admin routes/assets.
 */
export async function buildSite({ rootDir = DEFAULT_ROOT_DIR, includeDrafts = false } = {}) {
  const { config, essays, allTags } = await loadWritings(rootDir, { includeDrafts });
  const customPages = await loadPages(rootDir, { includeDrafts });
  const distDir = path.join(rootDir, 'dist');

  await fs.rm(distDir, { recursive: true, force: true });
  await ensureDir(path.join(distDir, 'assets'));
  await ensureDir(path.join(distDir, 'tags'));
  await ensureDir(path.join(distDir, 'archive'));
  await ensureDir(path.join(distDir, 'about'));

  await fs.copyFile(path.join(rootDir, 'src', 'styles', 'main.css'), path.join(distDir, 'assets', 'main.css'));
  await fs.copyFile(path.join(rootDir, 'src', 'scripts', 'site.js'), path.join(distDir, 'assets', 'site.js'));

  await copyDirIfExists(path.join(rootDir, 'writings', 'images'), path.join(distDir, 'images'));
  await copyDirIfExists(path.join(rootDir, 'src', 'images'), path.join(distDir, 'images'));

  await fs.writeFile(path.join(distDir, 'index.html'), renderHomePage(config, essays, allTags), 'utf8');
  await fs.writeFile(path.join(distDir, 'tags', 'index.html'), renderTagsPage(config, essays, allTags), 'utf8');
  await fs.writeFile(path.join(distDir, 'archive', 'index.html'), renderArchivePage(config, essays, allTags), 'utf8');
  await fs.writeFile(path.join(distDir, 'about', 'index.html'), renderAboutPage(config, essays), 'utf8');

  for (const page of customPages) {
    const pageDir = path.join(distDir, page.slug);
    await ensureDir(pageDir);
    await fs.writeFile(path.join(pageDir, 'index.html'), renderCustomPage(config, page), 'utf8');
  }

  for (let i = 0; i < essays.length; i += 1) {
    const essay = essays[i];
    const nextEssay = i > 0 ? essays[i - 1] : null;
    const prevEssay = i < essays.length - 1 ? essays[i + 1] : null;
    const essayTagSet = new Set(essay.tags.map((t) => t.slug));
    const relatedEssays = essays
      .filter((other) => other.slug !== essay.slug)
      .map((other) => ({
        essay: other,
        shared: other.tags.filter((t) => essayTagSet.has(t.slug)).length
      }))
      .filter((item) => item.shared > 0)
      .sort((a, b) => b.shared - a.shared)
      .slice(0, 3)
      .map((item) => item.essay);

    const essayDir = path.join(distDir, 'essays', essay.slug);
    await ensureDir(essayDir);
    const html = renderEssayPage(config, essay, { prevEssay, nextEssay, relatedEssays });
    await fs.writeFile(path.join(essayDir, 'index.html'), html, 'utf8');
  }

  await fs.writeFile(path.join(distDir, 'rss.xml'), renderRssFeed(config, essays), 'utf8');
  await fs.writeFile(path.join(distDir, 'sitemap.xml'), renderSitemap(config, essays, customPages), 'utf8');
  await fs.writeFile(path.join(distDir, '.nojekyll'), '', 'utf8');

  const rawDomain = String(config.customDomain || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .trim();
  if (rawDomain) {
    await fs.writeFile(path.join(distDir, 'CNAME'), `${rawDomain}\n`, 'utf8');
  }

  return { count: essays.length, pagesCount: customPages.length, distDir };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const includeDrafts = process.argv.includes('--drafts');
  const start = Date.now();
  const result = await buildSite({ includeDrafts });
  const elapsed = Date.now() - start;
  console.log(`Built Plato's Garden (${result.count} essays, ${result.pagesCount} pages) into dist/ in ${elapsed}ms.`);
}
