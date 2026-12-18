import { escapeHtml, smartTypography } from '../../scripts/markdown.mjs';

export function formatDate(dateStr = '') {
  if (!dateStr) return '';
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return escapeHtml(dateStr);
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function formatLongDate(dateStr = '') {
  if (!dateStr) return '';
  const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return escapeHtml(dateStr);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];
  return `${months[Number(match[2]) - 1] || match[2]} ${Number(match[3])}, ${match[1]}`;
}

function safeHex(color, fallback) {
  return /^#[0-9a-fA-F]{6}$/.test(String(color || '').trim())
    ? String(color).trim()
    : fallback;
}

const SVG_BRAND_MARK = `<svg class="brand-mark" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="2.5" y="2.5" width="19" height="19" stroke="currentColor" stroke-width="1.35"/>
  <line x1="7.5" y1="8" x2="16.5" y2="8" stroke="currentColor" stroke-width="1.35"/>
  <line x1="9" y1="8" x2="9" y2="16.5" stroke="currentColor" stroke-width="1.35"/>
  <line x1="15" y1="8" x2="15" y2="16.5" stroke="currentColor" stroke-width="1.35"/>
</svg>`;

function getNavItems(config, root) {
  const defaults = [
    { id: 'home', label: 'Writings', visible: true },
    { id: 'tags', label: 'Tags', visible: true },
    { id: 'archive', label: 'Archive', visible: true },
    { id: 'about', label: 'About', visible: true }
  ];
  const hrefMap = {
    home: `${root}index.html`,
    tags: `${root}tags/index.html`,
    archive: `${root}archive/index.html`,
    about: `${root}about/index.html`
  };
  const configured = Array.isArray(config.navigation) && config.navigation.length
    ? config.navigation
    : defaults;

  return configured
    .filter((item) => item.visible !== false && hrefMap[item.id])
    .map((item) => ({
      id: item.id,
      label: item.label || item.id,
      href: hrefMap[item.id]
    }));
}

function renderTagLinks(tags, targetHrefPrefix) {
  if (!tags || !tags.length) return '';
  return `<div class="tag-row">
    ${tags
      .map(
        (t) =>
          `<a class="tag-chip" href="${targetHrefPrefix}${escapeHtml(t.slug)}">#${escapeHtml(t.label)}</a>`
      )
      .join('\n    ')}
  </div>`;
}

function renderHeader(config, root, activeNav) {
  const layout = config.layout || {};
  const headerClass = layout.headerStyle === 'centered' ? 'site-header header-centered' : 'site-header';
  const navItems = getNavItems(config, root);
  const brandSubtitle = config.brandSubtitle || '';

  const linksHtml = navItems
    .map(
      (item) =>
        `<a class="nav-link${activeNav === item.id ? ' is-active' : ''}" href="${item.href}">${escapeHtml(smartTypography(item.label))}</a>`
    )
    .join('\n          ');

  return `<header class="${headerClass}" id="site-header">
      <div class="header-inner">
        <a class="brand" href="${root}index.html" aria-label="${escapeHtml(config.title)} home">
          ${SVG_BRAND_MARK}
          <span class="brand-text">
            <span class="brand-title">${escapeHtml(smartTypography(config.title))}</span>
            ${brandSubtitle ? `<span class="brand-sub">${escapeHtml(smartTypography(brandSubtitle))}</span>` : ''}
          </span>
        </a>

        <button class="nav-toggle" id="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Toggle navigation">
          <span></span><span></span>
        </button>

        <nav class="site-nav" id="site-nav" aria-label="Primary">
          ${linksHtml}
          <button class="theme-toggle" id="theme-toggle" type="button" aria-label="Toggle color mode" title="Toggle Light / Dark">
            <span class="theme-dot" aria-hidden="true"></span>
            <span class="theme-label" id="theme-label">Dark</span>
          </button>
        </nav>
      </div>
    </header>`;
}

function renderFooter(config, root) {
  const navItems = getNavItems(config, root);
  const footerLinks = [
    ...navItems.map((i) => `<a href="${i.href}">${escapeHtml(smartTypography(i.label))}</a>`),
    `<a href="${root}rss.xml">RSS</a>`
  ].join('\n          ');

  return `<footer class="site-footer">
      <div class="footer-inner">
        <div class="footer-meta">
          <span class="footer-title">${escapeHtml(smartTypography(config.title))}</span>
          <span class="footer-colophon">${escapeHtml(smartTypography(config.footerNote || ''))}</span>
        </div>
        <div class="footer-links" aria-label="Footer navigation">
          ${footerLinks}
        </div>
      </div>
    </footer>`;
}

function buildLayoutStyleVars(config) {
  const layout = config.layout || {};
  const paper = safeHex(layout.paperBackground, '#FAF9F5');
  const accent = safeHex(layout.accentColor || layout.accentOlive, '#2F4A43');
  const widthMap = {
    narrow: '36rem',
    classic: '41rem',
    wide: '47rem'
  };
  const proseMaxWidth = widthMap[layout.proseWidth] || '41rem';

  return `<style>
    :root {
      --bg: ${paper};
      --accent: ${accent};
      --prose-max-width: ${proseMaxWidth};
    }
  </style>`;
}

function renderBaseHtml({
  config,
  root = './',
  pageTitle,
  description,
  canonicalPath = '',
  activeNav = 'home',
  bodyClass = '',
  extraHead = '',
  extraScripts = '',
  mainHtml = ''
}) {
  const layout = config.layout || {};
  const defaultColorMode = layout.defaultColorMode === 'dark' ? 'dark' : 'light';
  const bodyFlags = [
    bodyClass,
    layout.enableDropCaps ? 'has-dropcaps' : '',
    layout.enableSidenotes === false ? 'no-sidenotes' : ''
  ]
    .filter(Boolean)
    .join(' ');

  const fullTitle = pageTitle
    ? `${pageTitle} — ${smartTypography(config.title)}`
    : `${smartTypography(config.title)} — ${smartTypography(config.subtitle)}`;
  const cleanSiteUrl = String(config.siteUrl || '').replace(/\/+$/, '');
  const canonicalUrl = cleanSiteUrl ? `${cleanSiteUrl}${canonicalPath}` : '';
  const faviconSvg = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${safeHex(layout.accentColor || layout.accentOlive, '#2F4A43')}"/><text x="16" y="21.5" font-family="sans-serif" font-weight="600" font-size="14" fill="#FAF9F5" text-anchor="middle">PG</text></svg>`
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(smartTypography(description || config.tagline || config.subtitle))}" />
  ${canonicalUrl ? `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />` : ''}
  <meta property="og:title" content="${escapeHtml(fullTitle)}" />
  <meta property="og:description" content="${escapeHtml(smartTypography(description || config.tagline || config.subtitle))}" />
  <meta property="og:type" content="${activeNav === 'essay' ? 'article' : 'website'}" />
  ${canonicalUrl ? `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />` : ''}
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${faviconSvg}" />
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(config.title)} RSS Feed" href="${root}rss.xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&display=swap" rel="stylesheet" />
  <script>
    (function () {
      try {
        var saved = localStorage.getItem('pg-theme');
        if (saved === 'dark' || saved === 'light') {
          document.documentElement.setAttribute('data-theme', saved);
        } else {
          document.documentElement.setAttribute('data-theme', '${defaultColorMode}');
        }
      } catch (e) {}
    })();
  </script>
  <link rel="stylesheet" href="${root}assets/main.css" />
  ${buildLayoutStyleVars(config)}
  ${extraHead}
</head>
<body class="${escapeHtml(bodyFlags)}">
  <a class="skip-link" href="#main-content">Skip to content</a>
  ${activeNav === 'essay' ? '<div class="reading-progress" id="reading-progress" aria-hidden="true"></div>' : ''}
  <div class="page-shell">
    ${renderHeader(config, root, activeNav)}
    <main id="main-content" class="main-content">
      ${mainHtml}
    </main>
    ${renderFooter(config, root)}
  </div>
  <script src="${root}assets/site.js" defer></script>
  ${extraScripts}
</body>
</html>
`;
}

export function renderHomePage(config, essays, allTags = []) {
  const layout = config.layout || {};
  const homeLayout = layout.homeLayout || 'utilitarian';
  const featured = essays.find((e) => e.featured) || essays[0] || null;

  const introHtml =
    layout.showIntro !== false
      ? `<section class="intro-block">
          ${config.heroEyebrow ? `<p class="intro-kicker">${escapeHtml(smartTypography(config.heroEyebrow))}</p>` : ''}
          <h1 class="intro-title">${escapeHtml(smartTypography(config.heroTitle || config.title))}</h1>
          ${config.tagline ? `<p class="intro-lead">${escapeHtml(smartTypography(config.tagline))}</p>` : ''}
        </section>`
      : '';

  const featuredHtml =
    featured && layout.showFeatured === true
      ? `<section class="pinned-section" aria-labelledby="pinned-heading">
          <div class="pinned-card">
            <div class="entry-meta">
              <span class="pinned-label">${escapeHtml(smartTypography(config.featuredSectionLabel || 'Pinned'))}</span>
              <span class="meta-sep" aria-hidden="true">/</span>
              <time datetime="${escapeHtml(featured.date)}">${escapeHtml(formatDate(featured.date))}</time>
              <span class="meta-sep" aria-hidden="true">·</span>
              <span>${escapeHtml(featured.readingLabel)}</span>
            </div>
            <h2 class="pinned-title" id="pinned-heading">
              <a href="./essays/${escapeHtml(featured.slug)}/index.html">${escapeHtml(smartTypography(featured.title))}</a>
            </h2>
            ${featured.subtitle ? `<p class="pinned-subtitle">${escapeHtml(smartTypography(featured.subtitle))}</p>` : ''}
            ${renderTagLinks(featured.tags, './index.html?tag=')}
          </div>
        </section>`
      : '';

  const tagFilterBarHtml =
    layout.showTagBar !== false
      ? `<div class="index-toolbar">
          <div class="search-wrap">
            <label class="sr-only" for="home-search">Search writings or tags</label>
            <input class="search-input" id="home-search" type="search" placeholder="Search titles, text, or #tags..." autocomplete="off" />
          </div>
          <div class="tag-filter-bar" role="tablist" aria-label="Filter writings by tag">
            <button class="tag-filter-btn is-active" type="button" data-tag-filter="all" role="tab" aria-selected="true">All (${essays.length})</button>
            ${allTags
              .map(
                (t) =>
                  `<button class="tag-filter-btn" type="button" data-tag-filter="${escapeHtml(t.slug)}" role="tab" aria-selected="false">#${escapeHtml(t.label)} (${t.count})</button>`
              )
              .join('\n            ')}
          </div>
        </div>`
      : '';

  const isGridMode = homeLayout === 'editorial-grid';
  const rowsHtml = essays
    .map((essay) => {
      const tagSlugs = essay.tags.map((t) => t.slug).join(' ');
      const searchText = `${essay.title} ${essay.subtitle} ${essay.excerpt} ${essay.tags.map((t) => `#${t.label} ${t.label}`).join(' ')}`.toLowerCase();
      const clickableTags = essay.tags
        .map(
          (t) =>
            `<button class="tag-chip" type="button" data-tag-pick="${escapeHtml(t.slug)}">#${escapeHtml(t.label)}</button>`
        )
        .join('\n              ');

      return `<li class="entry-item" data-tags="${escapeHtml(tagSlugs)}" data-search="${escapeHtml(searchText)}">
          <div class="entry-date-col">
            <time datetime="${escapeHtml(essay.date)}">${escapeHtml(formatDate(essay.date))}</time>
            <span class="entry-read-time">${escapeHtml(essay.readingLabel)}</span>
          </div>
          <div class="entry-main-col">
            <h3 class="entry-title">
              <a href="./essays/${escapeHtml(essay.slug)}/index.html">${escapeHtml(smartTypography(essay.title))}</a>
            </h3>
            ${essay.subtitle ? `<p class="entry-subtitle">${escapeHtml(smartTypography(essay.subtitle))}</p>` : ''}
            ${isGridMode && essay.excerpt ? `<p class="entry-excerpt">${escapeHtml(essay.excerpt)}</p>` : ''}
            ${clickableTags ? `<div class="tag-row">${clickableTags}</div>` : ''}
          </div>
        </li>`;
    })
    .join('\n        ');

  const mainHtml = `
      ${introHtml}
      ${featuredHtml}

      <section class="index-section${isGridMode ? ' index-grid-mode' : ''}" id="writings-index" aria-labelledby="index-heading">
        <div class="index-header">
          <div>
            ${config.ledgerKicker ? `<p class="section-kicker">${escapeHtml(smartTypography(config.ledgerKicker))}</p>` : ''}
            <h2 class="section-title" id="index-heading">${escapeHtml(smartTypography(config.ledgerHeading || 'Writings'))}</h2>
          </div>
          <span class="index-count" id="home-result-count">${essays.length} ${essays.length === 1 ? 'entry' : 'entries'}</span>
        </div>

        ${tagFilterBarHtml}

        ${
          essays.length > 0
            ? `<ol class="entry-list" id="home-entry-list">\n        ${rowsHtml}\n        </ol>`
            : `<p class="empty-state">No entries published yet.</p>`
        }
        <p class="empty-filter-msg" id="home-empty-msg" hidden>No matching essays for this search or tag.</p>
      </section>
  `;

  return renderBaseHtml({
    config,
    root: './',
    pageTitle: '',
    description: config.tagline,
    canonicalPath: '/',
    activeNav: 'home',
    bodyClass: `page-home home-layout-${homeLayout}`,
    mainHtml
  });
}

export function renderEssayPage(config, essay, { prevEssay, nextEssay, relatedEssays }) {
  const tocHtml =
    essay.toc && essay.toc.length >= 2
      ? `<nav class="essay-toc" aria-label="Contents">
          <p class="toc-label">Contents</p>
          <ol>
            ${essay.toc
              .map(
                (item) =>
                  `<li class="toc-lvl-${item.level}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`
              )
              .join('\n            ')}
          </ol>
        </nav>`
      : '';

  const epigraphHtml = essay.epigraph
    ? `<blockquote class="essay-epigraph">
        <p>${escapeHtml(smartTypography(essay.epigraph))}</p>
        ${essay.epigraphAuthor ? `<footer>— ${escapeHtml(smartTypography(essay.epigraphAuthor))}</footer>` : ''}
      </blockquote>`
    : '';

  const tagsHtml = renderTagLinks(essay.tags, '../../archive/index.html?tag=');

  const navNeighborsHtml =
    prevEssay || nextEssay
      ? `<nav class="essay-neighbors" aria-label="Adjacent essays">
          <div class="neighbor-slot">
            ${
              prevEssay
                ? `<span class="neighbor-label">Previous</span>
                   <a class="neighbor-link" href="../${escapeHtml(prevEssay.slug)}/index.html">← ${escapeHtml(smartTypography(prevEssay.title))}</a>`
                : ''
            }
          </div>
          <div class="neighbor-slot neighbor-next">
            ${
              nextEssay
                ? `<span class="neighbor-label">Next</span>
                   <a class="neighbor-link" href="../${escapeHtml(nextEssay.slug)}/index.html">${escapeHtml(smartTypography(nextEssay.title))} →</a>`
                : ''
            }
          </div>
        </nav>`
      : '';

  const relatedHtml =
    relatedEssays && relatedEssays.length > 0
      ? `<section class="related-section" aria-labelledby="related-heading">
          <p class="section-kicker" id="related-heading">Related by Tag</p>
          <ul class="related-list">
            ${relatedEssays
              .map(
                (rel) =>
                  `<li><a href="../${escapeHtml(rel.slug)}/index.html">${escapeHtml(smartTypography(rel.title))}</a><span>${escapeHtml(formatDate(rel.date))}</span></li>`
              )
              .join('\n            ')}
          </ul>
        </section>`
      : '';

  const mainHtml = `
    <article class="essay-article">
      <div class="essay-topbar">
        <a class="back-link" href="../../index.html">← Index</a>
        <div class="reader-controls">
          <button class="quiet-btn" id="font-smaller" type="button" aria-label="Decrease reading text size">A−</button>
          <button class="quiet-btn" id="font-larger" type="button" aria-label="Increase reading text size">A+</button>
          <button class="quiet-btn" id="quiet-toggle" type="button" aria-pressed="false">Focus</button>
        </div>
      </div>

      <header class="essay-header">
        <div class="entry-meta">
          <time datetime="${escapeHtml(essay.date)}">${escapeHtml(formatLongDate(essay.date))}</time>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>${escapeHtml(essay.readingLabel)}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>${essay.words} words</span>
        </div>
        <h1 class="essay-title">${escapeHtml(smartTypography(essay.title))}</h1>
        ${essay.subtitle ? `<p class="essay-subtitle">${escapeHtml(smartTypography(essay.subtitle))}</p>` : ''}
        ${tagsHtml}
      </header>

      ${epigraphHtml}
      ${tocHtml}

      <div class="essay-prose" id="essay-prose">
        ${essay.html}
        ${essay.footnotesHtml || ''}
      </div>

      <footer class="essay-end-colophon">
        <div class="essay-signature">
          <span>${escapeHtml(smartTypography(config.author?.name || config.title))}</span>
          ${essay.tags.length ? `<span class="meta-sep" aria-hidden="true">·</span>` : ''}
          ${tagsHtml}
        </div>
        ${relatedHtml}
        ${navNeighborsHtml}
      </footer>
    </article>
  `;

  return renderBaseHtml({
    config,
    root: '../../',
    pageTitle: smartTypography(essay.title),
    description: essay.subtitle || essay.excerpt,
    canonicalPath: `/essays/${essay.slug}/`,
    activeNav: 'essay',
    bodyClass: 'page-essay',
    mainHtml
  });
}

export function renderTagsPage(config, essays, allTags = []) {
  const tagChipsHtml = allTags
    .map(
      (t) =>
        `<a class="tag-directory-chip" href="#tag-${escapeHtml(t.slug)}" data-tag-jump="${escapeHtml(t.slug)}">#${escapeHtml(t.label)} <span class="tag-count">${t.count}</span></a>`
    )
    .join('\n      ');

  const tagGroupsHtml = allTags
    .map((tag) => {
      const listHtml = tag.essays
        .map(
          (e) => `<li class="tag-essay-row">
              <span class="tag-essay-date">${escapeHtml(formatDate(e.date))}</span>
              <div class="tag-essay-info">
                <a href="../essays/${escapeHtml(e.slug)}/index.html">${escapeHtml(smartTypography(e.title))}</a>
                ${e.subtitle ? `<p>${escapeHtml(smartTypography(e.subtitle))}</p>` : ''}
              </div>
              <span class="tag-essay-read">${escapeHtml(e.readingLabel)}</span>
            </li>`
        )
        .join('\n          ');

      return `<section class="tag-group" id="tag-${escapeHtml(tag.slug)}" data-tag-group="${escapeHtml(tag.label)}">
          <div class="tag-group-head">
            <h2 class="tag-group-title">#${escapeHtml(tag.label)}</h2>
            <a class="tag-archive-link" href="../archive/index.html?tag=${escapeHtml(tag.slug)}">Filter in Archive (${tag.count}) →</a>
          </div>
          <ul class="tag-essay-list">
            ${listHtml}
          </ul>
        </section>`;
    })
    .join('\n      ');

  const mainHtml = `
    <section class="page-intro">
      <p class="section-kicker">Taxonomy</p>
      <h1 class="page-heading">Tags</h1>
      <p class="page-lead">Browse and filter writings by topic across ${allTags.length} tags and ${essays.length} essays.</p>
    </section>

    <section class="tags-controls">
      <label class="sr-only" for="tags-search">Filter tags</label>
      <input class="search-input" id="tags-search" type="search" placeholder="Filter tags (e.g. philosophy, democracy, history)..." autocomplete="off" />
      <div class="tag-directory-cloud" id="tag-directory-cloud">
        ${tagChipsHtml || '<span class="muted-note">No tags yet.</span>'}
      </div>
    </section>

    <div class="tag-groups-stack" id="tag-groups-stack">
      ${tagGroupsHtml || '<p class="empty-state">No tagged essays yet.</p>'}
    </div>
    <p class="empty-filter-msg" id="tags-empty-msg" hidden>No tags match that filter.</p>
  `;

  return renderBaseHtml({
    config,
    root: '../',
    pageTitle: 'Tags',
    description: 'Searchable tag directory for all writings.',
    canonicalPath: '/tags/',
    activeNav: 'tags',
    bodyClass: 'page-tags',
    mainHtml
  });
}

export function renderArchivePage(config, essays, allTags = []) {
  const byYear = new Map();
  for (const e of essays) {
    const year = String(e.date || '').slice(0, 4) || 'Undated';
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push(e);
  }

  const yearsHtml = Array.from(byYear.entries())
    .map(([year, list]) => {
      const rows = list
        .map((e) => {
          const tagSlugs = e.tags.map((t) => t.slug).join(' ');
          const searchStr = `${e.title} ${e.subtitle} ${e.excerpt} ${e.tags.map((t) => `#${t.label} ${t.label}`).join(' ')}`.toLowerCase();
          const tagsInline = e.tags
            .map(
              (t) =>
                `<button class="tag-chip" type="button" data-archive-tag-pick="${escapeHtml(t.slug)}">#${escapeHtml(t.label)}</button>`
            )
            .join('');

          return `<li class="archive-row" data-tags="${escapeHtml(tagSlugs)}" data-search="${escapeHtml(searchStr)}">
              <div class="archive-row-inner">
                <span class="archive-date">${escapeHtml(formatDate(e.date))}</span>
                <div class="archive-row-main">
                  <a class="archive-title-link" href="../essays/${escapeHtml(e.slug)}/index.html">${escapeHtml(smartTypography(e.title))}</a>
                  ${e.subtitle ? `<p class="archive-sub">${escapeHtml(smartTypography(e.subtitle))}</p>` : ''}
                </div>
                <div class="tag-row">${tagsInline}</div>
              </div>
            </li>`;
        })
        .join('\n          ');

      return `<section class="archive-year" data-year-group>
          <h2 class="year-heading">${escapeHtml(year)}</h2>
          <ul class="archive-list">
            ${rows}
          </ul>
        </section>`;
    })
    .join('\n      ');

  const mainHtml = `
    <section class="page-intro">
      <p class="section-kicker">Chronological Index</p>
      <h1 class="page-heading">Archive</h1>
      <p class="page-lead">Search across titles, text, and tags.</p>
    </section>

    <section class="archive-controls" aria-label="Search and filter archive">
      <div class="search-field-wrap">
        <label class="sr-only" for="archive-search">Search essays</label>
        <input class="search-input" id="archive-search" type="search" placeholder="Search by title, text, or #tag..." autocomplete="off" />
      </div>
      <div class="tag-filter-bar" role="tablist" aria-label="Filter archive by tag">
        <button class="tag-filter-btn is-active" type="button" data-archive-tag="all">All (${essays.length})</button>
        ${allTags
          .map(
            (t) =>
              `<button class="tag-filter-btn" type="button" data-archive-tag="${escapeHtml(t.slug)}">#${escapeHtml(t.label)} (${t.count})</button>`
          )
          .join('\n        ')}
      </div>
    </section>

    <div class="archive-years" id="archive-years">
      ${yearsHtml || '<p class="empty-state">No entries yet.</p>'}
    </div>
    <p class="empty-filter-msg" id="archive-empty" hidden>No matching essays found.</p>
  `;

  return renderBaseHtml({
    config,
    root: '../',
    pageTitle: 'Archive',
    description: "Chronological archive and search index for Plato's Garden.",
    canonicalPath: '/archive/',
    activeNav: 'archive',
    bodyClass: 'page-archive',
    mainHtml
  });
}

export function renderAboutPage(config, essays) {
  const mainHtml = `
    <article class="about-layout">
      <header class="page-intro">
        <p class="section-kicker">Colophon</p>
        <h1 class="page-heading">${escapeHtml(smartTypography(config.aboutHeading || 'About'))}</h1>
        <p class="page-lead">${escapeHtml(smartTypography(config.tagline))}</p>
      </header>

      <div class="about-prose">
        <p><strong>${escapeHtml(smartTypography(config.title))}</strong> is a personal publication for essays and notes on philosophy, politics, and the humanities. It is built as static HTML with zero trackers, cookies, or algorithmic feeds.</p>

        <hr class="section-break" aria-hidden="true" />

        <h2>Author</h2>
        <p><strong>${escapeHtml(smartTypography(config.author?.name || 'The Author'))}</strong> — ${escapeHtml(smartTypography(config.author?.bio || ''))}</p>
        <p class="muted-note">${config.author?.location ? `${escapeHtml(smartTypography(config.author.location))} · ` : ''}${essays.length} published ${essays.length === 1 ? 'essay' : 'essays'}</p>

        <h2>Feeds &amp; Navigation</h2>
        <p>Browse by <a href="../tags/index.html">Tags</a>, search the full <a href="../archive/index.html">Archive</a>, or subscribe via <a href="../rss.xml">RSS</a>.</p>
      </div>
    </article>
  `;

  return renderBaseHtml({
    config,
    root: '../',
    pageTitle: 'About',
    description: `About ${config.title}.`,
    canonicalPath: '/about/',
    activeNav: 'about',
    bodyClass: 'page-about',
    mainHtml
  });
}

export function renderRssFeed(config, essays) {
  const baseUrl = String(config.siteUrl || 'https://example.com').replace(/\/+$/, '');
  const items = essays
    .slice(0, 30)
    .map((e) => {
      const link = `${baseUrl}/essays/${e.slug}/index.html`;
      const pubDate = e.date ? new Date(`${e.date}T12:00:00Z`).toUTCString() : new Date().toUTCString();
      const categories = e.tags.map((t) => `<category>${escapeHtml(t.label)}</category>`).join('\n      ');
      return `    <item>
      <title>${escapeHtml(smartTypography(e.title))}</title>
      <link>${escapeHtml(link)}</link>
      <guid isPermaLink="true">${escapeHtml(link)}</guid>
      <pubDate>${escapeHtml(pubDate)}</pubDate>
      ${categories}
      <description>${escapeHtml(e.subtitle || e.excerpt)}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeHtml(smartTypography(config.title))}</title>
    <link>${escapeHtml(baseUrl)}/</link>
    <description>${escapeHtml(smartTypography(config.tagline || config.subtitle))}</description>
    <language>en</language>
    <atom:link href="${escapeHtml(baseUrl)}/rss.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}

export function renderSitemap(config, essays) {
  const baseUrl = String(config.siteUrl || 'https://example.com').replace(/\/+$/, '');
  const staticUrls = ['', '/tags/', '/archive/', '/about/'];
  const urls = [
    ...staticUrls.map((p) => `  <url><loc>${escapeHtml(`${baseUrl}${p}`)}</loc></url>`),
    ...essays.map(
      (e) =>
        `  <url><loc>${escapeHtml(`${baseUrl}/essays/${e.slug}/index.html`)}</loc>${
          e.date ? `<lastmod>${escapeHtml(e.date)}</lastmod>` : ''
        }</url>`
    )
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/xmlns/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}
