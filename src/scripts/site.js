/**
 * Client-side interactions for Plato's Garden:
 * - Light / Dark theme toggle
 * - Mobile navigation drawer
 * - Home clickable tags + live search (syncs ?tag= URL parameter)
 * - Tags directory instant filtering
 * - Archive live search + clickable tag filter (reads ?tag= URL parameter)
 * - Essay reading progress, text size, & Focus mode
 */

(function () {
  const root = document.documentElement;

  // 1. Theme Toggle
  const themeBtn = document.getElementById('theme-toggle');
  const themeLabel = document.getElementById('theme-label');

  function syncThemeUi() {
    const isDark = root.getAttribute('data-theme') === 'dark';
    if (themeLabel) {
      themeLabel.textContent = isDark ? 'Light' : 'Dark';
    }
  }

  syncThemeUi();

  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try {
        localStorage.setItem('pg-theme', next);
      } catch {}
      syncThemeUi();
    });
  }

  // 2. Mobile Navigation Drawer
  const navToggle = document.getElementById('nav-toggle');
  const siteNav = document.getElementById('site-nav');

  if (navToggle && siteNav) {
    navToggle.addEventListener('click', () => {
      const open = siteNav.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
  }

  // 3. Home Search & Clickable Tag Filtering
  const homeSearch = document.getElementById('home-search');
  const homeTagBtns = document.querySelectorAll('[data-tag-filter]');
  const homeEntryItems = document.querySelectorAll('#home-entry-list .entry-item');
  const homeEmptyMsg = document.getElementById('home-empty-msg');
  const homeCountEl = document.getElementById('home-result-count');
  const homeInlineTagPicks = document.querySelectorAll('[data-tag-pick]');

  if (homeEntryItems.length) {
    let activeTag = 'all';
    let searchQuery = '';

    const applyHomeFilter = (syncUrl = false) => {
      let visibleCount = 0;

      homeTagBtns.forEach((btn) => {
        const isMatch = btn.getAttribute('data-tag-filter') === activeTag;
        btn.classList.toggle('is-active', isMatch);
        btn.setAttribute('aria-selected', String(isMatch));
      });

      homeInlineTagPicks.forEach((chip) => {
        chip.classList.toggle('is-active', chip.getAttribute('data-tag-pick') === activeTag);
      });

      homeEntryItems.forEach((item) => {
        const tags = (item.getAttribute('data-tags') || '').split(/\s+/).filter(Boolean);
        const haystack = item.getAttribute('data-search') || '';
        const tagOk = activeTag === 'all' || tags.includes(activeTag);
        const queryOk = !searchQuery || haystack.includes(searchQuery);
        const show = tagOk && queryOk;
        item.hidden = !show;
        if (show) visibleCount += 1;
      });

      if (homeCountEl) {
        homeCountEl.textContent = `${visibleCount} ${visibleCount === 1 ? 'entry' : 'entries'}`;
      }
      if (homeEmptyMsg) {
        homeEmptyMsg.hidden = visibleCount > 0;
      }

      if (syncUrl && window.history && window.location.protocol !== 'file:') {
        const nextUrl = new URL(window.location.href);
        if (activeTag === 'all') nextUrl.searchParams.delete('tag');
        else nextUrl.searchParams.set('tag', activeTag);
        window.history.replaceState({}, '', nextUrl.toString());
      }
    };

    homeTagBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTag = btn.getAttribute('data-tag-filter') || 'all';
        applyHomeFilter(true);
      });
    });

    homeInlineTagPicks.forEach((chip) => {
      chip.addEventListener('click', () => {
        const picked = chip.getAttribute('data-tag-pick') || 'all';
        activeTag = activeTag === picked ? 'all' : picked;
        applyHomeFilter(true);
      });
    });

    if (homeSearch) {
      homeSearch.addEventListener('input', (e) => {
        searchQuery = String(e.target.value || '').trim().toLowerCase();
        applyHomeFilter(false);
      });
    }

    const urlTag = new URLSearchParams(window.location.search).get('tag');
    if (urlTag) {
      activeTag = urlTag.trim().toLowerCase();
      applyHomeFilter(false);
    }
  }

  // 4. Tags Directory Page Filter
  const tagsSearch = document.getElementById('tags-search');
  const tagGroups = document.querySelectorAll('[data-tag-group]');
  const tagDirectoryChips = document.querySelectorAll('[data-tag-jump]');
  const tagsEmptyMsg = document.getElementById('tags-empty-msg');

  if (tagsSearch && tagGroups.length) {
    tagsSearch.addEventListener('input', (e) => {
      const q = String(e.target.value || '').trim().toLowerCase().replace(/^#/, '');
      let visible = 0;

      tagGroups.forEach((group) => {
        const label = (group.getAttribute('data-tag-group') || '').toLowerCase();
        const text = group.textContent.toLowerCase();
        const match = !q || label.includes(q) || text.includes(q);
        group.hidden = !match;
        if (match) visible += 1;
      });

      tagDirectoryChips.forEach((chip) => {
        const slug = (chip.getAttribute('data-tag-jump') || '').toLowerCase();
        chip.hidden = Boolean(q && !slug.includes(q));
      });

      if (tagsEmptyMsg) {
        tagsEmptyMsg.hidden = visible > 0;
      }
    });
  }

  // 5. Archive Search & Clickable Tag Filtering
  const archiveSearch = document.getElementById('archive-search');
  const archiveTagBtns = document.querySelectorAll('[data-archive-tag]');
  const archiveInlinePicks = document.querySelectorAll('[data-archive-tag-pick]');
  const archiveRows = document.querySelectorAll('.archive-row');
  const archiveGroups = document.querySelectorAll('[data-year-group]');
  const archiveEmpty = document.getElementById('archive-empty');

  if (archiveRows.length) {
    let activeTag = 'all';
    let query = '';

    const updateArchive = (syncUrl = false) => {
      let totalVisible = 0;

      archiveTagBtns.forEach((btn) => {
        btn.classList.toggle('is-active', btn.getAttribute('data-archive-tag') === activeTag);
      });
      archiveInlinePicks.forEach((chip) => {
        chip.classList.toggle('is-active', chip.getAttribute('data-archive-tag-pick') === activeTag);
      });

      archiveRows.forEach((row) => {
        const rowTags = (row.getAttribute('data-tags') || '').split(/\s+/).filter(Boolean);
        const haystack = row.getAttribute('data-search') || '';
        const tagMatch = activeTag === 'all' || rowTags.includes(activeTag);
        const textMatch = !query || haystack.includes(query);
        const visible = tagMatch && textMatch;
        row.hidden = !visible;
        if (visible) totalVisible += 1;
      });

      archiveGroups.forEach((group) => {
        const anyVisible = group.querySelector('.archive-row:not([hidden])');
        group.hidden = !anyVisible;
      });

      if (archiveEmpty) {
        archiveEmpty.hidden = totalVisible > 0;
      }

      if (syncUrl && window.history && window.location.protocol !== 'file:') {
        const nextUrl = new URL(window.location.href);
        if (activeTag === 'all') nextUrl.searchParams.delete('tag');
        else nextUrl.searchParams.set('tag', activeTag);
        window.history.replaceState({}, '', nextUrl.toString());
      }
    };

    archiveTagBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTag = btn.getAttribute('data-archive-tag') || 'all';
        updateArchive(true);
      });
    });

    archiveInlinePicks.forEach((chip) => {
      chip.addEventListener('click', () => {
        const picked = chip.getAttribute('data-archive-tag-pick') || 'all';
        activeTag = activeTag === picked ? 'all' : picked;
        updateArchive(true);
      });
    });

    if (archiveSearch) {
      archiveSearch.addEventListener('input', (e) => {
        query = String(e.target.value || '').trim().toLowerCase();
        updateArchive(false);
      });
    }

    const urlTag = new URLSearchParams(window.location.search).get('tag');
    if (urlTag) {
      activeTag = urlTag.trim().toLowerCase();
      updateArchive(false);
    }
  }

  // 6. Essay Reading Progress, Typography Size & Focus Mode
  const progressBar = document.getElementById('reading-progress');
  const essayProse = document.getElementById('essay-prose');
  const smallerBtn = document.getElementById('font-smaller');
  const largerBtn = document.getElementById('font-larger');
  const quietBtn = document.getElementById('quiet-toggle');

  if (progressBar && essayProse) {
    const updateProgress = () => {
      const rect = essayProse.getBoundingClientRect();
      const total = essayProse.offsetHeight - window.innerHeight * 0.65;
      const scrolled = -rect.top + window.innerHeight * 0.25;
      const pct = total <= 0 ? 100 : Math.min(100, Math.max(0, (scrolled / total) * 100));
      progressBar.style.width = `${pct.toFixed(1)}%`;
    };
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress, { passive: true });
    updateProgress();
  }

  const baseComputed = parseFloat(getComputedStyle(root).getPropertyValue('--prose-size')) || 1.125;
  let fontScale = baseComputed;
  try {
    const storedScale = Number(localStorage.getItem('pg-font-scale'));
    if (storedScale >= 0.9 && storedScale <= 1.55) {
      fontScale = storedScale;
      root.style.setProperty('--prose-size', `${fontScale}rem`);
    }
  } catch {}

  const adjustFont = (delta) => {
    fontScale = Math.min(1.55, Math.max(0.95, Number((fontScale + delta).toFixed(4))));
    root.style.setProperty('--prose-size', `${fontScale}rem`);
    try {
      localStorage.setItem('pg-font-scale', String(fontScale));
    } catch {}
  };

  if (smallerBtn) smallerBtn.addEventListener('click', () => adjustFont(-0.0625));
  if (largerBtn) largerBtn.addEventListener('click', () => adjustFont(0.0625));

  if (quietBtn) {
    quietBtn.addEventListener('click', () => {
      const quiet = document.body.classList.toggle('is-quiet');
      quietBtn.setAttribute('aria-pressed', String(quiet));
    });
  }
})();
