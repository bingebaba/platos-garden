/**
 * Literary Markdown & Frontmatter parser for Plato's Garden.
 * Runs identically in Node.js (static build) and in browser ESM (Studio preview).
 */

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugify(text = '') {
  return String(text)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'untitled';
}

export function parseFrontmatter(raw = '') {
  const normalized = String(raw).replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { meta: {}, content: normalized.trim() };
  }

  const meta = {};
  const lines = match[1].split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();

    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
    } else if (val === 'true') {
      val = true;
    } else if (val === 'false') {
      val = false;
    }
    meta[key] = val;
  }

  return { meta, content: match[2].trim() };
}

export function parseTags(rawTags, fallbackTheme = '') {
  const rawList = [];
  if (Array.isArray(rawTags)) {
    rawList.push(...rawTags);
  } else if (typeof rawTags === 'string' && rawTags.trim()) {
    const cleaned = rawTags.trim().replace(/^\[/, '').replace(/\]$/, '');
    rawList.push(...cleaned.split(','));
  }
  if (!rawList.length && fallbackTheme) {
    rawList.push(fallbackTheme);
  }

  const seen = new Set();
  const tags = [];
  for (const item of rawList) {
    const label = String(item || '').trim().replace(/^#/, '');
    if (!label) continue;
    const slug = slugify(label);
    if (!seen.has(slug)) {
      seen.add(slug);
      tags.push({ slug, label: label.toLowerCase() });
    }
  }
  return tags;
}

export function serializeFrontmatter(meta = {}, content = '') {
  const orderedKeys = [
    'title',
    'subtitle',
    'tags',
    'date',
    'featured',
    'epigraph',
    'epigraphAuthor',
    'readingTime',
    'status'
  ];

  const lines = ['---'];
  const emitted = new Set();

  const emitPair = (key, val) => {
    if (val === undefined || val === null || val === '') return;
    if (Array.isArray(val)) {
      const joined = val.map((v) => String(v).trim()).filter(Boolean).join(', ');
      if (!joined) return;
      lines.push(`${key}: ${joined}`);
    } else if (typeof val === 'boolean') {
      lines.push(`${key}: ${val}`);
    } else {
      const str = String(val).replace(/\n+/g, ' ').trim();
      const needsQuotes = /[:#"'{}]/.test(str) || str === 'true' || str === 'false';
      lines.push(`${key}: ${needsQuotes ? `"${str.replace(/"/g, '\\"')}"` : str}`);
    }
    emitted.add(key);
  };

  for (const key of orderedKeys) {
    if (key in meta) emitPair(key, meta[key]);
  }
  for (const [key, val] of Object.entries(meta)) {
    if (!emitted.has(key)) emitPair(key, val);
  }

  lines.push('---', '', String(content || '').trim(), '');
  return lines.join('\n');
}

export function smartTypography(text = '') {
  return String(text)
    .replace(/---/g, '\u2014')
    .replace(/--/g, '\u2013')
    .replace(/\.\.\./g, '\u2026')
    // Opening double quotes
    .replace(/(^|[\s(\u2014\u2013\[*_])"(?=\S)/g, '$1\u201C')
    // Closing double quotes
    .replace(/"/g, '\u201D')
    // Opening single quotes
    .replace(/(^|[\s(\u2014\u2013\u201C\[*_])'(?=\S)/g, '$1\u2018')
    // Apostrophes & closing single quotes
    .replace(/'/g, '\u2019');
}

function sanitizeUrl(url = '') {
  const trimmed = String(url).trim();
  if (!trimmed) return '#';
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:text/html')) {
    return '#';
  }
  return trimmed;
}

export function estimateReadingTime(markdown = '') {
  const plain = String(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[\^[^\]]+\]:.*$/gm, ' ')
    .replace(/[#>*_`~\[\]()]/g, ' ');
  const words = plain.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 220));
  return { words, minutes, label: `${minutes} min read` };
}

export function extractExcerpt(markdown = '', maxLength = 190) {
  const lines = String(markdown)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      return (
        t &&
        !t.startsWith('#') &&
        !t.startsWith('>') &&
        !t.startsWith('![') &&
        !t.startsWith('```') &&
        !/^\[\^[^\]]+\]:/.test(t) &&
        !/^[-*_]{3,}$/.test(t)
      );
    });

  const raw = lines
    .join(' ')
    .replace(/\[\^[^\]]+\]/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (raw.length <= maxLength) return smartTypography(raw);
  const sliced = raw.slice(0, maxLength).replace(/\s+\S*$/, '');
  return smartTypography(`${sliced}...`);
}

export function renderMarkdown(markdown = '', options = {}) {
  const normalized = String(markdown).replace(/\r\n/g, '\n');

  // 1. Extract footnote definitions (`[^key]: text` plus indented continuation lines)
  const footnoteDefs = new Map();
  const bodyLines = [];
  const rawLines = normalized.split('\n');
  let activeFnKey = null;

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    const fnMatch = line.match(/^\[\^([^\]]+)\]:\s*(.*)$/);
    if (fnMatch) {
      activeFnKey = fnMatch[1].trim();
      footnoteDefs.set(activeFnKey, fnMatch[2].trim());
      continue;
    }
    if (activeFnKey !== null && (/^(?: {2,}|\t)\S/.test(line) || line.trim() === '')) {
      if (line.trim() === '') {
        // Peek ahead to see if continuation follows
        const nextLine = rawLines[i + 1] || '';
        if (/^(?: {2,}|\t)\S/.test(nextLine)) {
          footnoteDefs.set(activeFnKey, `${footnoteDefs.get(activeFnKey)}\n`);
          continue;
        }
        activeFnKey = null;
      } else {
        footnoteDefs.set(activeFnKey, `${footnoteDefs.get(activeFnKey)} ${line.trim()}`);
        continue;
      }
    } else {
      activeFnKey = null;
    }
    bodyLines.push(line);
  }

  const footnoteOrder = [];
  const footnoteMap = new Map();
  const toc = [];
  const headingSlugCounts = new Map();

  const registerFootnote = (key) => {
    if (!footnoteDefs.has(key)) return null;
    if (footnoteMap.has(key)) return footnoteMap.get(key);
    const num = footnoteOrder.length + 1;
    footnoteOrder.push(key);
    footnoteMap.set(key, num);
    return num;
  };

  const renderInline = (text, { allowFootnotes = true } = {}) => {
    const tokens = [];
    const stash = (html) => {
      const id = `\u0000TOK${tokens.length}\u0000`;
      tokens.push(html);
      return id;
    };

    // Stash inline code before smart typography or emphasis
    let work = String(text).replace(/`([^`]+)`/g, (_, code) => {
      return stash(`<code>${escapeHtml(code)}</code>`);
    });

    // Stash inline images
    work = work.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, alt, src, title) => {
      const safeSrc = escapeHtml(sanitizeUrl(src));
      const safeAlt = escapeHtml(alt);
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      return stash(`<img src="${safeSrc}" alt="${safeAlt}"${titleAttr} loading="lazy" />`);
    });

    // Stash Markdown links
    work = work.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, rawUrl) => {
      const safeUrl = sanitizeUrl(rawUrl.trim());
      const isExternal = /^https?:\/\//i.test(safeUrl);
      const rel = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      const renderedLabel = renderInline(label, { allowFootnotes: false });
      return stash(`<a href="${escapeHtml(safeUrl)}"${rel}>${renderedLabel}</a>`);
    });

    // Stash footnotes
    if (allowFootnotes) {
      work = work.replace(/\[\^([^\]]+)\]/g, (full, key) => {
        const cleanKey = key.trim();
        const num = registerFootnote(cleanKey);
        if (!num) return full;
        const noteRaw = footnoteDefs.get(cleanKey) || '';
        const noteHtml = renderInline(noteRaw, { allowFootnotes: false });
        return stash(
          `<span class="sidenote-wrap">` +
            `<sup class="fn-ref" id="fnref-${num}">` +
              `<a href="#fn-${num}" aria-label="Note ${num}">${num}</a>` +
            `</sup>` +
            `<span class="sidenote" role="note">` +
              `<span class="sidenote-num">${num}.</span> ${noteHtml}` +
            `</span>` +
          `</span>`
        );
      });
    }

    // Apply smart typography before HTML escaping (stashed HTML tokens are unaffected)
    work = escapeHtml(smartTypography(work));

    // Emphasis formatting
    work = work
      .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_]+)__/g, '<strong>$1</strong>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/(^|[^\w])_([^_\n]+)_(?=[^\w]|$)/g, '$1<em>$2</em>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>');

    // Restore stashed HTML tokens (including links that might have emphasis inside)
    work = work.replace(/\u0000TOK(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || '');
    return work;
  };

  // 2. Extract fenced code blocks into placeholders
  const codeBlocks = [];
  const processedLines = [];
  let inCode = false;
  let codeLang = '';
  let codeBuffer = [];

  for (const line of bodyLines) {
    const fence = line.match(/^```([a-zA-Z0-9_-]*)\s*$/);
    if (fence) {
      if (!inCode) {
        inCode = true;
        codeLang = fence[1] || '';
        codeBuffer = [];
      } else {
        const idx = codeBlocks.length;
        const langClass = codeLang ? ` class="language-${escapeHtml(codeLang)}"` : '';
        codeBlocks.push(`<pre><code${langClass}>${escapeHtml(codeBuffer.join('\n'))}</code></pre>`);
        processedLines.push(`\u0000CODEBLOCK${idx}\u0000`);
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeBuffer.push(line);
    } else {
      processedLines.push(line);
    }
  }
  if (inCode) {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre><code>${escapeHtml(codeBuffer.join('\n'))}</code></pre>`);
    processedLines.push(`\u0000CODEBLOCK${idx}\u0000`);
  }

  // 3. Block-level parsing
  const htmlBlocks = [];
  let idx = 0;
  let firstProseParagraphUsed = false;

  const isBlockBoundary = (line) => {
    const t = line.trim();
    return (
      t === '' ||
      /^\u0000CODEBLOCK\d+\u0000$/.test(t) ||
      /^#{1,4}\s+/.test(t) ||
      /^>\s?/.test(t) ||
      /^([-*_])\1{2,}\s*$/.test(t) ||
      /^[-*+]\s+/.test(t) ||
      /^\d+\.\s+/.test(t) ||
      /^!\[[^\]]*\]\([^)]+\)\s*$/.test(t)
    );
  };

  while (idx < processedLines.length) {
    const line = processedLines[idx];
    const trimmed = line.trim();

    if (!trimmed) {
      idx += 1;
      continue;
    }

    // Code block placeholder
    const cbMatch = trimmed.match(/^\u0000CODEBLOCK(\d+)\u0000$/);
    if (cbMatch) {
      htmlBlocks.push(codeBlocks[Number(cbMatch[1])]);
      idx += 1;
      continue;
    }

    // Section fleuron / horizontal rule
    if (/^([-*_])\1{2,}\s*$/.test(trimmed)) {
      htmlBlocks.push('<hr class="section-fleuron" aria-hidden="true" />');
      idx += 1;
      continue;
    }

    // Headings (`#` inside essay maps to h2 so essay title remains sole h1)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const rawLevel = headingMatch[1].length;
      const level = Math.min(4, Math.max(2, rawLevel === 1 ? 2 : rawLevel));
      const rawText = headingMatch[2].replace(/\s+#+\s*$/, '').trim();
      let baseSlug = slugify(rawText.replace(/[*_`~]/g, ''));
      const seen = headingSlugCounts.get(baseSlug) || 0;
      headingSlugCounts.set(baseSlug, seen + 1);
      const id = seen > 0 ? `${baseSlug}-${seen + 1}` : baseSlug;

      if (level === 2 || level === 3) {
        toc.push({
          level,
          id,
          text: smartTypography(rawText.replace(/[*_`~]/g, ''))
        });
      }

      htmlBlocks.push(
        `<h${level} id="${id}">` +
          `<a class="heading-anchor" href="#${id}" aria-hidden="true">#</a>` +
          `${renderInline(rawText)}` +
        `</h${level}>`
      );
      idx += 1;
      continue;
    }

    // Standalone figure image
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/);
    if (imgMatch) {
      const alt = escapeHtml(imgMatch[1]);
      const src = escapeHtml(sanitizeUrl(imgMatch[2]));
      const caption = imgMatch[3] ? smartTypography(escapeHtml(imgMatch[3])) : alt;
      htmlBlocks.push(
        `<figure class="essay-figure">` +
          `<img src="${src}" alt="${alt}" loading="lazy" />` +
          (caption ? `<figcaption>${caption}</figcaption>` : '') +
        `</figure>`
      );
      idx += 1;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines = [];
      while (idx < processedLines.length && /^>\s?/.test(processedLines[idx].trim())) {
        quoteLines.push(processedLines[idx].trim().replace(/^>\s?/, ''));
        idx += 1;
      }

      let attribution = '';
      if (quoteLines.length > 1) {
        const last = quoteLines[quoteLines.length - 1].trim();
        if (/^(?:\u2014|--|~)\s*/.test(last)) {
          attribution = last.replace(/^(?:\u2014|--|~)\s*/, '');
          quoteLines.pop();
        }
      }

      // Split quote into sub-paragraphs by blank quote lines
      const subParagraphs = [];
      let current = [];
      for (const ql of quoteLines) {
        if (!ql.trim()) {
          if (current.length) {
            subParagraphs.push(`<p>${renderInline(current.join(' '))}</p>`);
            current = [];
          }
        } else {
          current.push(ql.trim());
        }
      }
      if (current.length) {
        subParagraphs.push(`<p>${renderInline(current.join(' '))}</p>`);
      }

      const citeHtml = attribution
        ? `<footer class="quote-cite">\u2014 ${renderInline(attribution)}</footer>`
        : '';
      htmlBlocks.push(`<blockquote>${subParagraphs.join('\n')}${citeHtml}</blockquote>`);
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (idx < processedLines.length && /^[-*+]\s+/.test(processedLines[idx].trim())) {
        items.push(`<li>${renderInline(processedLines[idx].trim().replace(/^[-*+]\s+/, ''))}</li>`);
        idx += 1;
      }
      htmlBlocks.push(`<ul>\n${items.join('\n')}\n</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (idx < processedLines.length && /^\d+\.\s+/.test(processedLines[idx].trim())) {
        items.push(`<li>${renderInline(processedLines[idx].trim().replace(/^\d+\.\s+/, ''))}</li>`);
        idx += 1;
      }
      htmlBlocks.push(`<ol>\n${items.join('\n')}\n</ol>`);
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (idx < processedLines.length && !isBlockBoundary(processedLines[idx])) {
      paraLines.push(processedLines[idx].trim());
      idx += 1;
    }
    const paraText = paraLines.join(' ');
    const renderedPara = renderInline(paraText);
    const useDropcap =
      !firstProseParagraphUsed &&
      options.dropcap !== false &&
      /^[A-Za-z"\u201C\u2018*_]/.test(paraText);
    if (useDropcap) {
      firstProseParagraphUsed = true;
      htmlBlocks.push(`<p class="lead-dropcap">${renderedPara}</p>`);
    } else {
      firstProseParagraphUsed = true;
      htmlBlocks.push(`<p>${renderedPara}</p>`);
    }
  }

  // 4. Render bottom footnotes section if any were referenced
  let footnotesHtml = '';
  if (footnoteOrder.length > 0) {
    const items = footnoteOrder.map((key) => {
      const num = footnoteMap.get(key);
      const rawNote = footnoteDefs.get(key) || '';
      return (
        `<li id="fn-${num}">` +
          `<span class="fn-body">${renderInline(rawNote, { allowFootnotes: false })}</span> ` +
          `<a class="fn-back" href="#fnref-${num}" aria-label="Back to note ${num}">\u21A9</a>` +
        `</li>`
      );
    });
    footnotesHtml =
      `<section class="footnotes" aria-label="Notes and references">` +
        `<h2 class="footnotes-heading">Notes &amp; Marginalia</h2>` +
        `<ol>${items.join('\n')}</ol>` +
      `</section>`;
  }

  return {
    html: htmlBlocks.join('\n\n'),
    footnotesHtml,
    toc,
    reading: estimateReadingTime(markdown),
    excerpt: extractExcerpt(markdown)
  };
}
