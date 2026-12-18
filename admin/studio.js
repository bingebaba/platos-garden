(function () {
  const md = window.PlatosMarkdown;
  if (!md) return;

  const toastEl = document.getElementById('global-toast');
  let allPosts = [];
  let knownTags = [];
  let siteConfig = null;
  let activeFileName = '';
  let slugEditedManually = false;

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

  // Tab navigation
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.hidden = panel.id !== `tab-${target}`;
      });
      if (target === 'publish') refreshGitStatus();
      if (target === 'headers') reloadFrame('headers-frame');
      if (target === 'layout') reloadFrame('layout-frame');
    });
  });

  function reloadFrame(id) {
    const frame = document.getElementById(id);
    if (frame) {
      frame.src = `/?_preview=${Date.now()}`;
    }
  }

  document.querySelectorAll('[data-refresh-frame]').forEach((btn) => {
    btn.addEventListener('click', () => reloadFrame(btn.getAttribute('data-refresh-frame')));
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
  // TAB 2 & 3: TITLES, HEADERS & LAYOUT CONFIG
  // =========================================================================
  function populateConfigForms(cfg) {
    siteConfig = cfg;

    document.getElementById('c-title').value = cfg.title || '';
    document.getElementById('c-brand-sub').value = cfg.brandSubtitle || '';
    document.getElementById('c-subtitle').value = cfg.subtitle || '';
    document.getElementById('c-footer-note').value = cfg.footerNote || '';
    document.getElementById('c-hero-eyebrow').value = cfg.heroEyebrow || '';
    document.getElementById('c-hero-title').value = cfg.heroTitle || '';
    document.getElementById('c-about-heading').value = cfg.aboutHeading || '';
    document.getElementById('c-tagline').value = cfg.tagline || '';
    document.getElementById('c-featured-label').value = cfg.featuredSectionLabel || '';
    document.getElementById('c-ledger-kicker').value = cfg.ledgerKicker || '';
    document.getElementById('c-ledger-heading').value = cfg.ledgerHeading || '';

    document.getElementById('c-author-name').value = cfg.author?.name || '';
    document.getElementById('c-author-loc').value = cfg.author?.location || '';
    document.getElementById('c-author-bio').value = cfg.author?.bio || '';

    const navWrap = document.getElementById('nav-editor-rows');
    const navItems = cfg.navigation || [
      { id: 'home', label: 'Writings', visible: true },
      { id: 'tags', label: 'Tags', visible: true },
      { id: 'archive', label: 'Archive', visible: true },
      { id: 'about', label: 'About', visible: true }
    ];
    navWrap.innerHTML = '';
    navItems.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'nav-row-editor';
      row.dataset.navId = item.id;
      row.innerHTML =
        `<span class="nav-id-tag">/${md.escapeHtml(item.id)}</span>` +
        `<input type="text" class="nav-label-input" value="${md.escapeHtml(item.label)}" style="padding:0.42rem 0.6rem; background:var(--bg); border:1px solid var(--rule);" />` +
        `<label class="toggle-item"><input type="checkbox" class="nav-visible-input" ${item.visible !== false ? 'checked' : ''} /> Visible</label>`;
      navWrap.appendChild(row);
    });

    const layout = cfg.layout || {};
    document.getElementById('l-header-style').value = layout.headerStyle || 'split';
    document.getElementById('l-home-layout').value = layout.homeLayout || 'utilitarian';
    document.getElementById('l-default-mode').value = layout.defaultColorMode || 'light';
    document.getElementById('l-prose-width').value = layout.proseWidth || 'classic';

    document.getElementById('l-show-intro').checked = layout.showIntro !== false;
    document.getElementById('l-show-tagbar').checked = layout.showTagBar !== false;
    document.getElementById('l-show-featured').checked = Boolean(layout.showFeatured);
    document.getElementById('l-dropcaps').checked = Boolean(layout.enableDropCaps);
    document.getElementById('l-sidenotes').checked = layout.enableSidenotes !== false;

    setColorPicker('l-color-bg', layout.paperBackground || '#FAF9F5');
    setColorPicker('l-color-accent', layout.accentColor || '#2F4A43');

    document.getElementById('g-site-url').value = cfg.siteUrl || '';
    document.getElementById('g-custom-domain').value = cfg.customDomain || '';
  }

  function setColorPicker(id, hex) {
    const input = document.getElementById(id);
    const label = document.getElementById(`${id}-hex`);
    input.value = hex;
    label.textContent = hex.toUpperCase();
  }

  ['l-color-bg', 'l-color-accent'].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener('input', () => {
      document.getElementById(`${id}-hex`).textContent = el.value.toUpperCase();
    });
  });

  document.getElementById('reset-colors-btn').addEventListener('click', () => {
    setColorPicker('l-color-bg', '#FAF9F5');
    setColorPicker('l-color-accent', '#2F4A43');
  });

  function collectConfigFromForms() {
    const next = JSON.parse(JSON.stringify(siteConfig || {}));

    next.title = document.getElementById('c-title').value.trim() || "Plato's Garden";
    next.brandSubtitle = document.getElementById('c-brand-sub').value.trim();
    next.subtitle = document.getElementById('c-subtitle').value.trim();
    next.footerNote = document.getElementById('c-footer-note').value.trim();
    next.heroEyebrow = document.getElementById('c-hero-eyebrow').value.trim();
    next.heroTitle = document.getElementById('c-hero-title').value.trim();
    next.aboutHeading = document.getElementById('c-about-heading').value.trim();
    next.tagline = document.getElementById('c-tagline').value.trim();
    next.featuredSectionLabel = document.getElementById('c-featured-label').value.trim();
    next.ledgerKicker = document.getElementById('c-ledger-kicker').value.trim();
    next.ledgerHeading = document.getElementById('c-ledger-heading').value.trim();

    next.author = {
      name: document.getElementById('c-author-name').value.trim(),
      location: document.getElementById('c-author-loc').value.trim(),
      bio: document.getElementById('c-author-bio').value.trim()
    };

    next.navigation = Array.from(document.querySelectorAll('.nav-row-editor')).map((row) => ({
      id: row.dataset.navId,
      label: row.querySelector('.nav-label-input').value.trim() || row.dataset.navId,
      visible: row.querySelector('.nav-visible-input').checked
    }));

    next.layout = {
      headerStyle: document.getElementById('l-header-style').value,
      homeLayout: document.getElementById('l-home-layout').value,
      defaultColorMode: document.getElementById('l-default-mode').value,
      proseWidth: document.getElementById('l-prose-width').value,
      showIntro: document.getElementById('l-show-intro').checked,
      showTagBar: document.getElementById('l-show-tagbar').checked,
      showFeatured: document.getElementById('l-show-featured').checked,
      enableDropCaps: document.getElementById('l-dropcaps').checked,
      enableSidenotes: document.getElementById('l-sidenotes').checked,
      paperBackground: document.getElementById('l-color-bg').value,
      accentColor: document.getElementById('l-color-accent').value
    };

    const siteUrlInput = document.getElementById('g-site-url').value.trim();
    if (siteUrlInput) next.siteUrl = siteUrlInput;
    next.customDomain = document.getElementById('g-custom-domain').value.trim().replace(/^https?:\/\//i, '').split('/')[0].trim();

    return next;
  }

  async function saveConfigAndRefresh(frameId, label) {
    try {
      const updated = collectConfigFromForms();
      const res = await api('/api/config', {
        method: 'POST',
        body: JSON.stringify({ config: updated })
      });
      populateConfigForms(res.config);
      if (frameId) reloadFrame(frameId);
      toast(`${label} saved and public site rebuilt.`);
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  }

  document.getElementById('save-headers-btn').addEventListener('click', () => {
    saveConfigAndRefresh('headers-frame', 'Titles & headers');
  });

  document.getElementById('save-layout-btn').addEventListener('click', () => {
    saveConfigAndRefresh('layout-frame', 'Layout & design');
  });

  document.getElementById('save-siteurl-btn').addEventListener('click', () => {
    saveConfigAndRefresh('', 'Site URL');
  });

  // =========================================================================
  // TAB 4: PUBLISH TO GITHUB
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
      const [cfgRes] = await Promise.all([api('/api/config'), loadPosts()]);
      populateConfigForms(cfgRes.config);
      if (allPosts.length) selectPost(allPosts[0]);
      else startNewPost();
    } catch (err) {
      toast(md.escapeHtml(err.message), true);
    }
  }

  boot();
})();
