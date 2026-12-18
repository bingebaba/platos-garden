(function () {
  const md = window.PlatosMarkdown;
  if (!md) return;

  const toastEl = document.getElementById('global-toast');
  let allPosts = [];
  let allCustomPages = [];
  let knownTags = [];
  let siteConfig = null;
  let activeFileName = '';
  let slugEditedManually = false;
  let activeCustomPageFile = '';
  let customPageSlugEdited = false;

  function toast(html, isError = false) {
    toastEl.innerHTML = html;
    toastEl.classList.toggle('is-error', isError);
    toastEl.hidden = false;
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired');
    }
    const data = await res.json();
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  }

  // Tab navigation
  function getActiveTab() {
    const active = document.querySelector('.tab-btn.is-active');
    return active ? active.getAttribute('data-tab') : 'posts';
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-btn').forEach((b) => {
        const isCurrent = b === btn;
        b.classList.toggle('is-active', isCurrent);
        b.setAttribute('aria-selected', String(isCurrent));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.hidden = panel.id !== `tab-${target}`;
      });
      if (target === 'publish') refreshGitStatus();
      if (target === 'headers') reloadFrame('headers-frame', 'headers-preview-route');
      if (target === 'layout') reloadFrame('layout-frame', 'layout-preview-route');
      if (target === 'media') loadMedia();
    });
  });

  // Ctrl+S / Cmd+S quick save
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      const tab = getActiveTab();
      if (tab === 'posts') {
        e.preventDefault();
        document.getElementById('save-post-btn').click();
      } else if (tab === 'headers') {
        e.preventDefault();
        document.getElementById('save-headers-btn').click();
      } else if (tab === 'layout') {
        e.preventDefault();
        document.getElementById('save-layout-btn').click();
      }
    }
  });

  function reloadFrame(frameId, selectId) {
    const frame = document.getElementById(frameId);
    const select = selectId ? document.getElementById(selectId) : null;
    if (!frame) return;
    const route = select ? select.value || '/' : '/';
    const sep = route.includes('?') ? '&' : '?';
    frame.src = `${route}${sep}_preview=${Date.now()}`;
  }

  document.querySelectorAll('[data-refresh-frame]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-refresh-frame');
      const selectId = id === 'headers-frame' ? 'headers-preview-route' : 'layout-preview-route';
      reloadFrame(id, selectId);
    });
  });

  document.getElementById('headers-preview-route').addEventListener('change', () => {
    reloadFrame('headers-frame', 'headers-preview-route');
  });
  document.getElementById('layout-preview-route').addEventListener('change', () => {
    reloadFrame('layout-frame', 'layout-preview-route');
  });

  document.getElementById('logout-btn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.replace('/login');
  });

  // =========================================================================
  // TAB 1: ESSAYS & DRAFTS
  // =========================================================================
  const postListEl = document.getElementById('post-list');
  const postSearchEl = document.getElementById('post-search');
  const elTitle = document.getElementById('p-title');
  const elSlug = document.getElementById('p-slug');
  const elTags = document.getElementById('p-tags');
  const elTagSuggestions = document.getElementById('p-tag-suggestions');
  const elSubtitle = document.getElementById('p-subtitle');
  const elDate = document.getElementById('p-date');
  const elStatus = document.getElementById('p-status');
  const elEpigraph = document.getElementById('p-epigraph');
  const elEpigraphAuthor = document.getElementById('p-epigraph-author');
  const elFeatured = document.getElementById('p-featured');
  const elBody = document.getElementById('p-body');

  const elFileBadge = document.getElementById('post-file-badge');
  const elMetrics = document.getElementById('post-metrics');
  const btnDeletePost = document.getElementById('delete-post-btn');
  const linkViewPost = document.getElementById('view-post-link');

  function renderTagSuggestions() {
    if (!elTagSuggestions) return;
    const currentSet = new Set(md.parseTags(elTags.value).map((t) => t.slug));
    elTagSuggestions.innerHTML = '';
    knownTags.forEach((tag) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tag-suggest-btn${currentSet.has(tag.slug) ? ' is-active' : ''}`;
      btn.textContent = `#${tag.label}`;
      btn.addEventListener('click', () => {
        const list = md.parseTags(elTags.value).map((t) => t.label);
        const idx = list.findIndex((x) => md.slugify(x) === tag.slug);
        if (idx >= 0) list.splice(idx, 1);
        else list.push(tag.label);
        elTags.value = list.join(', ');
        updatePostPreview();
      });
      elTagSuggestions.appendChild(btn);
    });
  }

  function updatePostPreview() {
    const title = elTitle.value.trim() || 'Untitled Essay';
    const subtitle = elSubtitle.value.trim();
    const epigraph = elEpigraph.value.trim();
    const epigraphAuthor = elEpigraphAuthor.value.trim();
    const parsedTags = md.parseTags(elTags.value);
    const rendered = md.renderMarkdown(elBody.value);

    document.getElementById('pv-title').textContent = md.smartTypography(title);
    document.getElementById('pv-date').textContent = elDate.value || '';
    document.getElementById('pv-read').textContent = rendered.reading.label;
    document.getElementById('pv-tags').textContent = parsedTags.map((t) => `#${t.label}`).join(' ');
    elMetrics.textContent = `${rendered.reading.words} words · ${rendered.reading.label}`;

    const pvSub = document.getElementById('pv-subtitle');
    pvSub.textContent = md.smartTypography(subtitle);
    pvSub.hidden = !subtitle;

    const pvEpWrap = document.getElementById('pv-epigraph-wrap');
    const pvEp = document.getElementById('pv-epigraph');
    const pvEpAuth = document.getElementById('pv-epigraph-author');
    if (epigraph) {
      pvEp.textContent = md.smartTypography(epigraph);
      pvEpAuth.textContent = epigraphAuthor ? `— ${md.smartTypography(epigraphAuthor)}` : '';
      pvEpAuth.hidden = !epigraphAuthor;
      pvEpWrap.hidden = false;
    } else {
      pvEpWrap.hidden = true;
    }

    document.getElementById('pv-prose').innerHTML =
      (rendered.html || '<p>Begin writing to preview…</p>') + (rendered.footnotesHtml || '');
    renderTagSuggestions();
  }

  function renderPostSidebar() {
    const q = postSearchEl.value.trim().toLowerCase();
    postListEl.innerHTML = '';
    allPosts
      .filter((p) => {
        const tagText = (p.tags || []).map((t) => `#${t.label} ${t.label}`).join(' ');
        return !q || `${p.title} ${tagText} ${p.status}`.toLowerCase().includes(q);
      })
      .forEach((post) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `post-item-btn${post.fileName === activeFileName ? ' is-active' : ''}`;
        const tagStr = (post.tags || []).map((t) => `#${t.label}`).join(' ');
        btn.innerHTML =
          `<span class="post-item-title">${md.escapeHtml(post.title)}</span>` +
          `<span class="post-item-meta">${md.escapeHtml(post.date)} · ${post.status === 'draft' ? 'DRAFT' : 'Published'} ${tagStr ? `· ${md.escapeHtml(tagStr)}` : ''}</span>`;
        btn.addEventListener('click', () => selectPost(post));
        li.appendChild(btn);
        postListEl.appendChild(li);
      });
  }

  function selectPost(post) {
    const parsed = md.parseFrontmatter(post.rawMarkdown);
    const meta = parsed.meta || {};
    const parsedTags = md.parseTags(meta.tags, meta.theme || meta.category || '');
    activeFileName = post.fileName;
    slugEditedManually = true;
    elTitle.value = meta.title || post.title;
    elSlug.value = post.slug;
    elTags.value = parsedTags.map((t) => t.label).join(', ');
    elSubtitle.value = meta.subtitle || '';
    elDate.value = String(meta.date || post.date).slice(0, 10);
    elStatus.value = String(meta.status || 'published').toLowerCase() === 'draft' ? 'draft' : 'published';
    elEpigraph.value = meta.epigraph || '';
    elEpigraphAuthor.value = meta.epigraphAuthor || '';
    elFeatured.checked = Boolean(meta.featured);
    elBody.value = parsed.content || '';

    elFileBadge.textContent = `writings/${post.fileName}`;
    btnDeletePost.hidden = false;
    linkViewPost.href = `/essays/${post.slug}/index.html`;
    linkViewPost.hidden = elStatus.value === 'draft';
    renderPostSidebar();
    updatePostPreview();
  }

  function startNewPost() {
    activeFileName = '';
    slugEditedManually = false;
    elTitle.value = '';
    elSlug.value = '';
    elTags.value = 'philosophy';
    elSubtitle.value = '';
    elDate.value = new Date().toISOString().slice(0, 10);
    elStatus.value = 'published';
    elEpigraph.value = '';
    elEpigraphAuthor.value = '';
    elFeatured.checked = false;
    elBody.value = '';
    elFileBadge.textContent = 'New essay';
    btnDeletePost.hidden = true;
    linkViewPost.hidden = true;
    renderPostSidebar();
    updatePostPreview();
  }

  elTitle.addEventListener('input', () => {
    if (!slugEditedManually && !activeFileName) {
      elSlug.value = md.slugify(elTitle.value);
    }
    updatePostPreview();
  });

  elSlug.addEventListener('input', () => {
    slugEditedManually = true;
  });

  [elTags, elSubtitle, elDate, elStatus, elEpigraph, elEpigraphAuthor, elFeatured, elBody].forEach((el) => {
    el.addEventListener('input', updatePostPreview);
    el.addEventListener('change', updatePostPreview);
  });

  postSearchEl.addEventListener('input', renderPostSidebar);
  document.getElementById('new-post-btn').addEventListener('click', startNewPost);
  document.getElementById('toggle-preview-btn').addEventListener('click', () => {
    document.getElementById('split-editor').classList.toggle('is-write-only');
  });

  document.querySelectorAll('.md-bar [data-md]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-md');
      const start = elBody.selectionStart;
      const end = elBody.selectionEnd;
      const sel = elBody.value.slice(start, end);
      let insert = '';
      if (action === 'h2') insert = `\n\n## ${sel || 'Section Heading'}\n\n`;
      else if (action === 'quote') insert = `\n\n> ${sel || 'Quotation text.'}\n> — Attribution\n\n`;
      else if (action === 'italic') insert = `*${sel || 'phrase'}*`;
      else if (action === 'bold') insert = `**${sel || 'concept'}**`;
      else if (action === 'link') insert = `[${sel || 'link text'}](https://)`;
      else if (action === 'divider') insert = `\n\n---\n\n`;
      else if (action === 'footnote') {
        const n = (elBody.value.match(/\[\^\d+\]/g) || []).length + 1;
        elBody.setRangeText(`${sel}[^${n}]`, start, end, 'end');
        elBody.value = `${elBody.value.trimEnd()}\n\n[^${n}]: Note or source.\n`;
        elBody.focus();
        updatePostPreview();
        return;
      }
      elBody.setRangeText(insert, start, end, 'end');
      elBody.focus();
      updatePostPreview();
    });
  });

  // Inline image upload & insert in Essay editor
  const inlineImgInput = document.getElementById('inline-image-input');
  document.getElementById('insert-image-btn').addEventListener('click', () => inlineImgInput.click());
  inlineImgInput.addEventListener('change', async () => {
    const file = inlineImgInput.files?.[0];
    if (!file) return;
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await api('/api/media', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, dataBase64 })
      });
      const snippet = `\n\n${res.essayMarkdown}\n\n`;
      elBody.setRangeText(snippet, elBody.selectionStart, elBody.selectionEnd, 'end');
      elBody.focus();
      updatePostPreview();
      toast(`Uploaded <code>${md.escapeHtml(res.fileName)}</code> and inserted into essay.`);
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    } finally {
      inlineImgInput.value = '';
    }
  });

  document.getElementById('save-post-btn').addEventListener('click', async () => {
    const title = elTitle.value.trim();
    if (!title) {
      toast('Please enter a title before saving.', true);
      elTitle.focus();
      return;
    }
    const cleanSlug = md.slugify(elSlug.value.trim() || title);
    const tags = md.parseTags(elTags.value).map((t) => t.label);
    const meta = {
      title,
      subtitle: elSubtitle.value.trim(),
      tags,
      date: elDate.value || new Date().toISOString().slice(0, 10),
      featured: elFeatured.checked,
      epigraph: elEpigraph.value.trim(),
      epigraphAuthor: elEpigraphAuthor.value.trim(),
      status: elStatus.value === 'draft' ? 'draft' : undefined
    };
    const markdown = md.serializeFrontmatter(meta, elBody.value);

    try {
      const result = await api('/api/essays', {
        method: 'POST',
        body: JSON.stringify({
          originalFileName: activeFileName,
          fileName: `${cleanSlug}.md`,
          markdown
        })
      });
      await loadPosts();
      const updated = allPosts.find((p) => p.fileName === result.fileName);
      if (updated) selectPost(updated);
      toast(
        elStatus.value === 'draft'
          ? `Saved draft <code>writings/${md.escapeHtml(result.fileName)}</code>.`
          : `Saved <code>writings/${md.escapeHtml(result.fileName)}</code> and rebuilt site. <a href="/essays/${md.escapeHtml(result.slug)}/index.html" target="_blank">Open Essay →</a>`
      );
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  });

  btnDeletePost.addEventListener('click', async () => {
    if (!activeFileName) return;
    if (!window.confirm(`Delete writings/${activeFileName}? This cannot be undone.`)) return;
    try {
      await api(`/api/essays/${encodeURIComponent(activeFileName)}`, { method: 'DELETE' });
      toast(`Deleted <code>writings/${md.escapeHtml(activeFileName)}</code> and rebuilt site.`);
      await loadPosts();
      if (allPosts.length) selectPost(allPosts[0]);
      else startNewPost();
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  });

  async function loadPosts() {
    const data = await api('/api/essays');
    allPosts = data.essays || [];
    knownTags = data.allTags || [];
    renderPostSidebar();
    renderTagSuggestions();
  }

  // =========================================================================
  // TAB 2: NAVIGATION, COPY, ABOUT & CUSTOM PAGES
  // =========================================================================
  function createNavRowEl(item) {
    const isBuiltin = item.type !== 'custom' && ['home', 'tags', 'archive', 'about'].includes(item.id);
    const row = document.createElement('div');
    row.className = 'nav-row-editor';
    row.dataset.navId = item.id;
    row.dataset.navType = isBuiltin ? 'builtin' : 'custom';

    row.innerHTML =
      `<span class="nav-id-tag">${isBuiltin ? '/' + md.escapeHtml(item.id) : 'custom'}</span>` +
      `<input type="text" class="nav-label-input" value="${md.escapeHtml(item.label || '')}" placeholder="Label" style="padding:0.4rem 0.55rem; background:var(--bg); border:1px solid var(--rule);" />` +
      (isBuiltin
        ? `<span style="font-size:0.74rem; color:var(--muted);">Built-in route</span>`
        : `<input type="text" class="nav-href-input" value="${md.escapeHtml(item.href || '')}" placeholder="https://... or page/index.html" style="padding:0.4rem 0.55rem; background:var(--bg); border:1px solid var(--rule);" />`) +
      `<div class="nav-order-btns">
        <button type="button" class="icon-mini-btn nav-up" title="Move up">↑</button>
        <button type="button" class="icon-mini-btn nav-down" title="Move down">↓</button>
        ${isBuiltin ? '' : '<button type="button" class="icon-mini-btn nav-remove" title="Remove">×</button>'}
      </div>` +
      `<label class="toggle-item"><input type="checkbox" class="nav-visible-input" ${item.visible !== false ? 'checked' : ''} /> Show</label>`;

    row.querySelector('.nav-up').addEventListener('click', () => {
      if (row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
    });
    row.querySelector('.nav-down').addEventListener('click', () => {
      if (row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row);
    });
    const rmBtn = row.querySelector('.nav-remove');
    if (rmBtn) rmBtn.addEventListener('click', () => row.remove());
    return row;
  }

  document.getElementById('add-nav-link-btn').addEventListener('click', () => {
    const navWrap = document.getElementById('nav-editor-rows');
    navWrap.appendChild(
      createNavRowEl({
        id: `link-${Date.now()}`,
        label: 'New Link',
        href: 'https://',
        visible: true,
        type: 'custom'
      })
    );
  });

  // Custom Pages CRUD
  const cpSelect = document.getElementById('cp-select');
  const cpTitle = document.getElementById('cp-title');
  const cpSlug = document.getElementById('cp-slug');
  const cpKicker = document.getElementById('cp-kicker');
  const cpStatus = document.getElementById('cp-status');
  const cpSubtitle = document.getElementById('cp-subtitle');
  const cpBody = document.getElementById('cp-body');
  const cpDeleteBtn = document.getElementById('cp-delete-btn');
  const cpAddNavBtn = document.getElementById('cp-add-nav-btn');

  function startNewCustomPage() {
    activeCustomPageFile = '';
    customPageSlugEdited = false;
    cpSelect.value = '';
    cpTitle.value = '';
    cpSlug.value = '';
    cpKicker.value = '';
    cpStatus.value = 'published';
    cpSubtitle.value = '';
    cpBody.value = '';
    cpDeleteBtn.hidden = true;
    cpAddNavBtn.hidden = true;
  }

  function refreshPreviewRouteDropdowns() {
    const baseOptions = [
      { value: '/', label: 'Home (/)' },
      { value: '/tags/index.html', label: 'Tags (/tags/)' },
      { value: '/archive/index.html', label: 'Archive (/archive/)' },
      { value: '/about/index.html', label: 'About (/about/)' },
      ...allCustomPages
        .filter((p) => p.status !== 'draft')
        .map((p) => ({ value: `/${p.slug}/index.html`, label: `Page: ${p.title}` })),
      ...allPosts
        .filter((p) => p.status !== 'draft')
        .slice(0, 5)
        .map((p) => ({ value: `/essays/${p.slug}/index.html`, label: `Essay: ${p.title}` }))
    ];
    ['headers-preview-route', 'layout-preview-route'].forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const prev = sel.value;
      sel.innerHTML = baseOptions
        .map((o) => `<option value="${md.escapeHtml(o.value)}">${md.escapeHtml(o.label)}</option>`)
        .join('');
      if (baseOptions.some((o) => o.value === prev)) sel.value = prev;
    });
  }

  async function loadCustomPages() {
    const data = await api('/api/pages');
    allCustomPages = data.pages || [];
    const currentVal = cpSelect.value;
    cpSelect.innerHTML = '<option value="">— Create New Custom Page —</option>';
    allCustomPages.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.fileName;
      opt.textContent = `${p.title} (/${p.slug}/)${p.status === 'draft' ? ' [DRAFT]' : ''}`;
      cpSelect.appendChild(opt);
    });
    if (currentVal && allCustomPages.some((p) => p.fileName === currentVal)) {
      cpSelect.value = currentVal;
    }
    refreshPreviewRouteDropdowns();
  }

  cpSelect.addEventListener('change', () => {
    const page = allCustomPages.find((p) => p.fileName === cpSelect.value);
    if (!page) {
      startNewCustomPage();
      return;
    }
    const parsed = md.parseFrontmatter(page.rawMarkdown);
    const meta = parsed.meta || {};
    activeCustomPageFile = page.fileName;
    customPageSlugEdited = true;
    cpTitle.value = meta.title || page.title;
    cpSlug.value = page.slug;
    cpKicker.value = meta.kicker || '';
    cpStatus.value = page.status === 'draft' ? 'draft' : 'published';
    cpSubtitle.value = meta.subtitle || '';
    cpBody.value = parsed.content || '';
    cpDeleteBtn.hidden = false;
    cpAddNavBtn.hidden = false;
  });

  cpTitle.addEventListener('input', () => {
    if (!customPageSlugEdited && !activeCustomPageFile) {
      cpSlug.value = md.slugify(cpTitle.value);
    }
  });
  cpSlug.addEventListener('input', () => {
    customPageSlugEdited = true;
  });

  document.getElementById('cp-new-btn').addEventListener('click', startNewCustomPage);

  cpAddNavBtn.addEventListener('click', () => {
    const title = cpTitle.value.trim() || 'Page';
    const slug = md.slugify(cpSlug.value.trim() || title);
    const navWrap = document.getElementById('nav-editor-rows');
    navWrap.appendChild(
      createNavRowEl({
        id: slug,
        label: title,
        href: `${slug}/index.html`,
        visible: true,
        type: 'custom'
      })
    );
    toast(`Added <strong>${md.escapeHtml(title)}</strong> to Header Navigation. Click <strong>Save &amp; Rebuild</strong> at top to publish nav changes.`);
  });

  document.getElementById('cp-save-btn').addEventListener('click', async () => {
    const title = cpTitle.value.trim();
    if (!title) {
      toast('Enter a title for the custom page.', true);
      return;
    }
    const slug = md.slugify(cpSlug.value.trim() || title);
    const markdown = md.serializeFrontmatter(
      {
        title,
        slug,
        kicker: cpKicker.value.trim(),
        subtitle: cpSubtitle.value.trim(),
        status: cpStatus.value === 'draft' ? 'draft' : undefined
      },
      cpBody.value
    );
    try {
      const res = await api('/api/pages', {
        method: 'POST',
        body: JSON.stringify({
          originalFileName: activeCustomPageFile,
          fileName: `${slug}.md`,
          markdown
        })
      });
      activeCustomPageFile = res.fileName;
      await loadCustomPages();
      cpSelect.value = res.fileName;
      cpDeleteBtn.hidden = false;
      cpAddNavBtn.hidden = false;
      reloadFrame('headers-frame', 'headers-preview-route');
      toast(
        `Saved custom page <code>/${md.escapeHtml(res.slug)}/index.html</code>. ` +
        `<a href="/${md.escapeHtml(res.slug)}/index.html" target="_blank">Open Page →</a>`
      );
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  });

  cpDeleteBtn.addEventListener('click', async () => {
    if (!activeCustomPageFile) return;
    if (!window.confirm(`Delete custom page pages/${activeCustomPageFile}?`)) return;
    try {
      await api(`/api/pages/${encodeURIComponent(activeCustomPageFile)}`, { method: 'DELETE' });
      toast(`Deleted custom page <code>${md.escapeHtml(activeCustomPageFile)}</code>.`);
      startNewCustomPage();
      await loadCustomPages();
      reloadFrame('headers-frame', 'headers-preview-route');
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  });

  // =========================================================================
  // TAB 3: LAYOUT, PRESETS, COLORS & COPY CONFIG SYNC
  // =========================================================================
  const THEME_PRESETS = {
    utilitarian: {
      fontPreset: 'utilitarian',
      defaultColorMode: 'light',
      paperBackground: '#FAF9F5',
      surfaceBackground: '#F1EFE9',
      inkColor: '#171715',
      mutedColor: '#6E6C65',
      accentColor: '#2F4A43',
      darkBackground: '#131413',
      darkSurface: '#1B1C1A',
      darkInk: '#E7E6E1',
      darkMuted: '#8A8880',
      darkAccent: '#82A89C'
    },
    'crisp-white': {
      fontPreset: 'modern-sans',
      defaultColorMode: 'light',
      paperBackground: '#FFFFFF',
      surfaceBackground: '#F4F4F5',
      inkColor: '#111111',
      mutedColor: '#666666',
      accentColor: '#18181B',
      darkBackground: '#0E0E10',
      darkSurface: '#18181B',
      darkInk: '#F4F4F5',
      darkMuted: '#9A9AA2',
      darkAccent: '#D4D4D8'
    },
    'warm-notebook': {
      fontPreset: 'editorial-serif',
      defaultColorMode: 'light',
      paperBackground: '#F5EFE2',
      surfaceBackground: '#EAE1CE',
      inkColor: '#221E19',
      mutedColor: '#72685A',
      accentColor: '#7A3E26',
      darkBackground: '#181512',
      darkSurface: '#221E19',
      darkInk: '#EDE4D4',
      darkMuted: '#9A8E7D',
      darkAccent: '#C98A68'
    },
    'technical-slate': {
      fontPreset: 'technical-mono',
      defaultColorMode: 'light',
      paperBackground: '#F5F7FA',
      surfaceBackground: '#E9EEF5',
      inkColor: '#0F172A',
      mutedColor: '#526074',
      accentColor: '#1E40AF',
      darkBackground: '#0B1120',
      darkSurface: '#131C31',
      darkInk: '#E2E8F0',
      darkMuted: '#94A3B8',
      darkAccent: '#60A5FA'
    },
    'ink-obsidian': {
      fontPreset: 'utilitarian',
      defaultColorMode: 'dark',
      paperBackground: '#FAF9F5',
      surfaceBackground: '#F1EFE9',
      inkColor: '#171715',
      mutedColor: '#6E6C65',
      accentColor: '#2F4A43',
      darkBackground: '#111211',
      darkSurface: '#1A1C19',
      darkInk: '#ECEAE3',
      darkMuted: '#8F8D84',
      darkAccent: '#82A89C'
    }
  };

  function setColorPicker(id, hex) {
    const input = document.getElementById(id);
    const label = document.getElementById(`${id}-hex`);
    if (!input || !label) return;
    input.value = hex;
    label.textContent = String(hex).toUpperCase();
  }

  [
    'l-color-bg', 'l-color-surface', 'l-color-ink', 'l-color-muted', 'l-color-accent',
    'l-dark-bg', 'l-dark-surface', 'l-dark-ink', 'l-dark-muted', 'l-dark-accent'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      document.getElementById(`${id}-hex`).textContent = el.value.toUpperCase();
    });
  });

  document.getElementById('l-prose-px').addEventListener('input', (e) => {
    document.getElementById('l-prose-px-val').textContent = e.target.value;
  });
  document.getElementById('l-line-height').addEventListener('input', (e) => {
    document.getElementById('l-line-height-val').textContent = e.target.value;
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = THEME_PRESETS[btn.getAttribute('data-preset')];
      if (!p) return;
      document.getElementById('l-font-preset').value = p.fontPreset;
      document.getElementById('l-default-mode').value = p.defaultColorMode;
      setColorPicker('l-color-bg', p.paperBackground);
      setColorPicker('l-color-surface', p.surfaceBackground);
      setColorPicker('l-color-ink', p.inkColor);
      setColorPicker('l-color-muted', p.mutedColor);
      setColorPicker('l-color-accent', p.accentColor);
      setColorPicker('l-dark-bg', p.darkBackground);
      setColorPicker('l-dark-surface', p.darkSurface);
      setColorPicker('l-dark-ink', p.darkInk);
      setColorPicker('l-dark-muted', p.darkMuted);
      setColorPicker('l-dark-accent', p.darkAccent);
      toast('Applied preset colors & typography. Click <strong>Save &amp; Rebuild</strong> to preview.');
    });
  });

  function populateConfigForms(cfg) {
    siteConfig = cfg;
    const labels = cfg.labels || {};
    const layout = cfg.layout || {};

    document.getElementById('c-title').value = cfg.title || '';
    document.getElementById('c-monogram').value = cfg.brandMonogram ?? 'PG';
    document.getElementById('c-show-mark').checked = cfg.showBrandMark !== false;
    document.getElementById('c-brand-sub').value = cfg.brandSubtitle || '';
    document.getElementById('c-subtitle').value = cfg.subtitle || '';
    document.getElementById('c-footer-note').value = cfg.footerNote || '';

    document.getElementById('c-hero-eyebrow').value = cfg.heroEyebrow || '';
    document.getElementById('c-hero-title').value = cfg.heroTitle || '';
    document.getElementById('c-tagline').value = cfg.tagline || '';
    document.getElementById('c-featured-label').value = cfg.featuredSectionLabel || 'Pinned';
    document.getElementById('c-ledger-kicker').value = cfg.ledgerKicker || '';
    document.getElementById('c-ledger-heading').value = cfg.ledgerHeading || '';
    document.getElementById('c-label-all').value = labels.allFilterLabel || 'All';
    document.getElementById('c-label-search').value = labels.searchPlaceholder || 'Search titles, text, or #tags...';

    document.getElementById('c-about-kicker').value = cfg.aboutKicker || 'Colophon';
    document.getElementById('c-about-heading').value = cfg.aboutHeading || 'About';
    document.getElementById('c-about-body').value = cfg.aboutBody || '';
    document.getElementById('c-author-name').value = cfg.author?.name || '';
    document.getElementById('c-author-loc').value = cfg.author?.location || '';
    document.getElementById('c-author-bio').value = cfg.author?.bio || '';

    document.getElementById('c-label-tags-heading').value = labels.tagsHeading || 'Tags';
    document.getElementById('c-label-tags-kicker').value = labels.tagsKicker || 'Taxonomy';
    document.getElementById('c-label-tags-lead').value = labels.tagsLead || 'Browse and filter writings by topic.';
    document.getElementById('c-label-archive-heading').value = labels.archiveHeading || 'Archive';
    document.getElementById('c-label-archive-kicker').value = labels.archiveKicker || 'Chronological Index';
    document.getElementById('c-label-archive-lead').value = labels.archiveLead || 'Search across titles, text, and tags.';
    document.getElementById('c-label-back').value = labels.backToIndex || '← Index';
    document.getElementById('c-label-focus').value = labels.focusButtonLabel || 'Focus';
    document.getElementById('c-label-toc').value = labels.tocLabel || 'Contents';
    document.getElementById('c-label-related').value = labels.relatedHeading || 'Related by Tag';
    document.getElementById('c-label-prev').value = labels.previousLabel || 'Previous';
    document.getElementById('c-label-next').value = labels.nextLabel || 'Next';

    const navWrap = document.getElementById('nav-editor-rows');
    const navItems = cfg.navigation || [
      { id: 'home', label: 'Writings', visible: true, type: 'builtin' },
      { id: 'tags', label: 'Tags', visible: true, type: 'builtin' },
      { id: 'archive', label: 'Archive', visible: true, type: 'builtin' },
      { id: 'about', label: 'About', visible: true, type: 'builtin' }
    ];
    navWrap.innerHTML = '';
    navItems.forEach((item) => navWrap.appendChild(createNavRowEl(item)));

    // Layout & Appearance
    document.getElementById('l-header-style').value = layout.headerStyle || 'split';
    document.getElementById('l-home-layout').value = layout.homeLayout || 'utilitarian';
    document.getElementById('l-font-preset').value = layout.fontPreset || 'utilitarian';
    document.getElementById('l-default-mode').value = layout.defaultColorMode || 'light';

    const px = Number(layout.proseSizePx) || 18;
    const lh = Number(layout.proseLineHeight) || 1.72;
    document.getElementById('l-prose-px').value = px;
    document.getElementById('l-prose-px-val').textContent = String(px);
    document.getElementById('l-line-height').value = lh;
    document.getElementById('l-line-height-val').textContent = String(lh);

    document.getElementById('l-prose-width').value = layout.proseWidth || 'classic';
    document.getElementById('l-container-width').value = layout.containerWidth || 'standard';

    document.getElementById('l-sticky-header').checked = Boolean(layout.stickyHeader);
    document.getElementById('l-show-brand-sub').checked = layout.showBrandSubtitle !== false;
    document.getElementById('l-show-theme-toggle').checked = layout.showThemeToggle !== false;
    document.getElementById('l-show-intro').checked = layout.showIntro !== false;
    document.getElementById('l-show-search').checked = layout.showSearchBox !== false;
    document.getElementById('l-show-tagbar').checked = layout.showTagBar !== false;
    document.getElementById('l-show-subtitles').checked = layout.showEntrySubtitles !== false;
    document.getElementById('l-show-entry-tags').checked = layout.showEntryTags !== false;
    document.getElementById('l-show-readtime').checked = layout.showReadingTime !== false;
    document.getElementById('l-show-featured').checked = Boolean(layout.showFeatured);

    document.getElementById('l-show-progress').checked = layout.showProgressBar !== false;
    document.getElementById('l-show-toc').checked = layout.showToc !== false;
    document.getElementById('l-show-wordcount').checked = layout.showWordCount !== false;
    document.getElementById('l-dropcaps').checked = Boolean(layout.enableDropCaps);
    document.getElementById('l-sidenotes').checked = layout.enableSidenotes !== false;
    document.getElementById('l-show-related').checked = layout.showRelated !== false;
    document.getElementById('l-show-neighbors').checked = layout.showNeighbors !== false;

    setColorPicker('l-color-bg', layout.paperBackground || '#FAF9F5');
    setColorPicker('l-color-surface', layout.surfaceBackground || '#F1EFE9');
    setColorPicker('l-color-ink', layout.inkColor || '#171715');
    setColorPicker('l-color-muted', layout.mutedColor || '#6E6C65');
    setColorPicker('l-color-accent', layout.accentColor || '#2F4A43');

    setColorPicker('l-dark-bg', layout.darkBackground || '#131413');
    setColorPicker('l-dark-surface', layout.darkSurface || '#1B1C1A');
    setColorPicker('l-dark-ink', layout.darkInk || '#E7E6E1');
    setColorPicker('l-dark-muted', layout.darkMuted || '#8A8880');
    setColorPicker('l-dark-accent', layout.darkAccent || '#82A89C');

    document.getElementById('l-custom-css').value = layout.customCss || '';

    document.getElementById('g-site-url').value = cfg.siteUrl || '';
    document.getElementById('g-custom-domain').value = cfg.customDomain || '';
  }

  function collectConfigFromForms() {
    const next = JSON.parse(JSON.stringify(siteConfig || {}));

    next.title = document.getElementById('c-title').value.trim() || "Plato's Garden";
    next.brandMonogram = document.getElementById('c-monogram').value.trim();
    next.showBrandMark = document.getElementById('c-show-mark').checked;
    next.brandSubtitle = document.getElementById('c-brand-sub').value.trim();
    next.subtitle = document.getElementById('c-subtitle').value.trim();
    next.footerNote = document.getElementById('c-footer-note').value.trim();

    next.heroEyebrow = document.getElementById('c-hero-eyebrow').value.trim();
    next.heroTitle = document.getElementById('c-hero-title').value.trim();
    next.tagline = document.getElementById('c-tagline').value.trim();
    next.featuredSectionLabel = document.getElementById('c-featured-label').value.trim();
    next.ledgerKicker = document.getElementById('c-ledger-kicker').value.trim();
    next.ledgerHeading = document.getElementById('c-ledger-heading').value.trim();

    next.aboutKicker = document.getElementById('c-about-kicker').value.trim();
    next.aboutHeading = document.getElementById('c-about-heading').value.trim();
    next.aboutBody = document.getElementById('c-about-body').value;

    next.author = {
      name: document.getElementById('c-author-name').value.trim(),
      location: document.getElementById('c-author-loc').value.trim(),
      bio: document.getElementById('c-author-bio').value.trim()
    };

    next.labels = {
      allFilterLabel: document.getElementById('c-label-all').value.trim() || 'All',
      searchPlaceholder: document.getElementById('c-label-search').value.trim(),
      tagsHeading: document.getElementById('c-label-tags-heading').value.trim() || 'Tags',
      tagsKicker: document.getElementById('c-label-tags-kicker').value.trim(),
      tagsLead: document.getElementById('c-label-tags-lead').value.trim(),
      archiveHeading: document.getElementById('c-label-archive-heading').value.trim() || 'Archive',
      archiveKicker: document.getElementById('c-label-archive-kicker').value.trim(),
      archiveLead: document.getElementById('c-label-archive-lead').value.trim(),
      backToIndex: document.getElementById('c-label-back').value.trim() || '← Index',
      focusButtonLabel: document.getElementById('c-label-focus').value.trim() || 'Focus',
      tocLabel: document.getElementById('c-label-toc').value.trim() || 'Contents',
      relatedHeading: document.getElementById('c-label-related').value.trim() || 'Related by Tag',
      previousLabel: document.getElementById('c-label-prev').value.trim() || 'Previous',
      nextLabel: document.getElementById('c-label-next').value.trim() || 'Next'
    };

    next.navigation = Array.from(document.querySelectorAll('.nav-row-editor')).map((row) => {
      const type = row.dataset.navType || 'builtin';
      const hrefInput = row.querySelector('.nav-href-input');
      return {
        id: row.dataset.navId,
        label: row.querySelector('.nav-label-input').value.trim() || row.dataset.navId,
        visible: row.querySelector('.nav-visible-input').checked,
        type,
        ...(hrefInput ? { href: hrefInput.value.trim() } : {})
      };
    });

    next.layout = {
      headerStyle: document.getElementById('l-header-style').value,
      homeLayout: document.getElementById('l-home-layout').value,
      fontPreset: document.getElementById('l-font-preset').value,
      defaultColorMode: document.getElementById('l-default-mode').value,
      proseSizePx: Number(document.getElementById('l-prose-px').value),
      proseLineHeight: Number(document.getElementById('l-line-height').value),
      proseWidth: document.getElementById('l-prose-width').value,
      containerWidth: document.getElementById('l-container-width').value,
      stickyHeader: document.getElementById('l-sticky-header').checked,
      showBrandSubtitle: document.getElementById('l-show-brand-sub').checked,
      showThemeToggle: document.getElementById('l-show-theme-toggle').checked,
      showIntro: document.getElementById('l-show-intro').checked,
      showSearchBox: document.getElementById('l-show-search').checked,
      showTagBar: document.getElementById('l-show-tagbar').checked,
      showEntrySubtitles: document.getElementById('l-show-subtitles').checked,
      showEntryTags: document.getElementById('l-show-entry-tags').checked,
      showReadingTime: document.getElementById('l-show-readtime').checked,
      showFeatured: document.getElementById('l-show-featured').checked,
      showProgressBar: document.getElementById('l-show-progress').checked,
      showToc: document.getElementById('l-show-toc').checked,
      showWordCount: document.getElementById('l-show-wordcount').checked,
      enableDropCaps: document.getElementById('l-dropcaps').checked,
      enableSidenotes: document.getElementById('l-sidenotes').checked,
      showRelated: document.getElementById('l-show-related').checked,
      showNeighbors: document.getElementById('l-show-neighbors').checked,
      paperBackground: document.getElementById('l-color-bg').value,
      surfaceBackground: document.getElementById('l-color-surface').value,
      inkColor: document.getElementById('l-color-ink').value,
      mutedColor: document.getElementById('l-color-muted').value,
      accentColor: document.getElementById('l-color-accent').value,
      darkBackground: document.getElementById('l-dark-bg').value,
      darkSurface: document.getElementById('l-dark-surface').value,
      darkInk: document.getElementById('l-dark-ink').value,
      darkMuted: document.getElementById('l-dark-muted').value,
      darkAccent: document.getElementById('l-dark-accent').value,
      customCss: document.getElementById('l-custom-css').value
    };

    const siteUrlInput = document.getElementById('g-site-url').value.trim();
    if (siteUrlInput) next.siteUrl = siteUrlInput;
    next.customDomain = document.getElementById('g-custom-domain').value.trim().replace(/^https?:\/\//i, '').split('/')[0].trim();

    return next;
  }

  async function saveConfigAndRefresh(frameId, selectId, label) {
    try {
      const updated = collectConfigFromForms();
      const res = await api('/api/config', {
        method: 'POST',
        body: JSON.stringify({ config: updated })
      });
      populateConfigForms(res.config);
      if (frameId) reloadFrame(frameId, selectId);
      toast(`${label} saved and public site rebuilt.`);
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  }

  document.getElementById('save-headers-btn').addEventListener('click', () => {
    saveConfigAndRefresh('headers-frame', 'headers-preview-route', 'Pages, headers & copy');
  });

  document.getElementById('save-layout-btn').addEventListener('click', () => {
    saveConfigAndRefresh('layout-frame', 'layout-preview-route', 'Layout & appearance');
  });

  document.getElementById('save-siteurl-btn').addEventListener('click', () => {
    saveConfigAndRefresh('', '', 'Domain settings');
  });

  // =========================================================================
  // TAB 4: MEDIA LIBRARY
  // =========================================================================
  const mediaGrid = document.getElementById('media-grid');
  const mediaFileInput = document.getElementById('media-file-input');
  const mediaDropzone = document.getElementById('media-dropzone');

  async function uploadMediaFiles(files) {
    for (const file of Array.from(files || [])) {
      const dataBase64 = await fileToBase64(file);
      await api('/api/media', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, dataBase64 })
      });
    }
    await loadMedia();
    toast(`Uploaded ${files.length} image(s) to <code>writings/images/</code>.`);
  }

  async function loadMedia() {
    try {
      const data = await api('/api/media');
      const images = data.images || [];
      mediaGrid.innerHTML = '';
      if (!images.length) {
        mediaGrid.innerHTML = '<p style="color:var(--muted);">No images uploaded yet.</p>';
        return;
      }
      images.forEach((img) => {
        const card = document.createElement('div');
        card.className = 'media-card';
        const kb = Math.max(1, Math.round(img.sizeBytes / 1024));
        card.innerHTML =
          `<img class="media-thumb" src="${md.escapeHtml(img.url)}" alt="${md.escapeHtml(img.fileName)}" />` +
          `<div class="media-name">${md.escapeHtml(img.fileName)} (${kb} KB)</div>` +
          `<div class="media-actions">
            <button type="button" class="btn-secondary copy-essay-md">Copy Essay Tag</button>
            <button type="button" class="btn-danger delete-img-btn">Delete</button>
          </div>`;
        card.querySelector('.copy-essay-md').addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(img.essayMarkdown);
            toast(`Copied <code>${md.escapeHtml(img.essayMarkdown)}</code>`);
          } catch {
            toast(`Paste this into your essay: <code>${md.escapeHtml(img.essayMarkdown)}</code>`);
          }
        });
        card.querySelector('.delete-img-btn').addEventListener('click', async () => {
          if (!window.confirm(`Delete writings/images/${img.fileName}?`)) return;
          await api(`/api/media/${encodeURIComponent(img.fileName)}`, { method: 'DELETE' });
          await loadMedia();
          toast(`Deleted image <code>${md.escapeHtml(img.fileName)}</code>.`);
        });
        mediaGrid.appendChild(card);
      });
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  }

  document.getElementById('media-upload-btn').addEventListener('click', () => mediaFileInput.click());
  mediaFileInput.addEventListener('change', async () => {
    if (!mediaFileInput.files?.length) return;
    try {
      await uploadMediaFiles(mediaFileInput.files);
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    } finally {
      mediaFileInput.value = '';
    }
  });
  mediaDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    mediaDropzone.classList.add('is-dragover');
  });
  mediaDropzone.addEventListener('dragleave', () => mediaDropzone.classList.remove('is-dragover'));
  mediaDropzone.addEventListener('drop', async (e) => {
    e.preventDefault();
    mediaDropzone.classList.remove('is-dragover');
    if (e.dataTransfer?.files?.length) {
      try {
        await uploadMediaFiles(e.dataTransfer.files);
      } catch (err) {
        toast(md.escapeHtml(err.message), true);
      }
    }
  });

  // =========================================================================
  // TAB 5: PUBLISH TO GITHUB
  // =========================================================================
  async function refreshGitStatus() {
    const branchEl = document.getElementById('g-branch');
    const remoteEl = document.getElementById('g-remote');
    const outEl = document.getElementById('g-status-output');
    try {
      const data = await api('/api/github/status');
      branchEl.textContent = data.branch || 'Not initialized yet';
      remoteEl.textContent = data.remoteUrl || 'Not connected';
      if (data.remoteUrl) {
        document.getElementById('g-remote-input').value = data.remoteUrl;
      }
      outEl.textContent = data.statusText || 'Working tree clean — everything is committed.';
    } catch (err) {
      outEl.textContent = `Could not inspect Git status: ${err.message}`;
    }
  }

  document.getElementById('refresh-git-btn').addEventListener('click', refreshGitStatus);

  document.getElementById('connect-remote-btn').addEventListener('click', async () => {
    const remoteUrl = document.getElementById('g-remote-input').value.trim();
    if (!remoteUrl) {
      toast('Enter your GitHub repository URL first.', true);
      return;
    }
    try {
      const data = await api('/api/github/remote', {
        method: 'POST',
        body: JSON.stringify({ remoteUrl })
      });
      toast(`Connected GitHub remote: <code>${md.escapeHtml(data.remoteUrl)}</code>`);
      await refreshGitStatus();
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  });

  document.getElementById('publish-github-btn').addEventListener('click', async () => {
    const btn = document.getElementById('publish-github-btn');
    const message = document.getElementById('g-commit-msg').value.trim() || "Update Plato's Garden";
    btn.disabled = true;
    btn.textContent = 'Pushing…';
    try {
      const data = await api('/api/github/publish', {
        method: 'POST',
        body: JSON.stringify({ message })
      });
      document.getElementById('g-status-output').textContent = data.output || 'Pushed successfully.';
      toast('Published changes to GitHub! GitHub Actions will rebuild your Pages site shortly.');
    } catch (err) {
      document.getElementById('g-status-output').textContent = err.message;
      toast(`GitHub push notice: ${md.escapeHtml(err.message)}`, true);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Commit & Push to GitHub';
    }
  });

  async function boot() {
    try {
      const [cfgRes] = await Promise.all([api('/api/config'), loadPosts(), loadCustomPages()]);
      populateConfigForms(cfgRes.config);
      if (allPosts.length) selectPost(allPosts[0]);
      else startNewPost();
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  }

  boot();
})();
