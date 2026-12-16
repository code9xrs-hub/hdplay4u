const API_PREFIX = '/api';
const FALLBACK_POSTER = 'https://via.placeholder.com/640x360/181818/aaaaaa?text=No+Thumbnail';

const state = {
  mode: 'browse', // 'browse' | 'watch'
  view: 'home',   // 'home' | 'latest' | 'movies' | 'series' | 'industries' | 'languages' | 'genres' | 'search'
  industry: '',
  lang: '',
  genre: '',
  page: 1,
  query: '',
  items: [],
  filters: { industries: [], languages: [], genres: [] },
  filtersLoaded: false,
  watchUrl: '',
  lastBrowseSearch: ''
};

function getApiBase() {
  if (window.HDPLAY4U_API_ORIGIN) {
    return String(window.HDPLAY4U_API_ORIGIN).replace(/\/+$/, '');
  }
  const host = window.location.hostname;
  if ((host === 'localhost' || host === '127.0.0.1') && window.location.port !== '3000') {
    return 'http://localhost:3000';
  }
  return window.location.origin.startsWith('http')
    ? window.location.origin
    : 'http://localhost:3000';
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJs(str) {
  if (!str) return '';
  return String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

const pageCache = new Map();
const PAGE_CACHE_MAX = 50;

async function fetchJsonSafe(url) {
  const cached = pageCache.get(url);
  if (cached && Date.now() < cached.expiry) {
    return cached.data;
  }
  const res = await fetch(url);
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Invalid JSON response (HTTP ${res.status})`);
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  if (pageCache.size >= PAGE_CACHE_MAX) {
    const oldest = pageCache.keys().next().value;
    if (oldest) pageCache.delete(oldest);
  }
  pageCache.set(url, { data, expiry: Date.now() + 5 * 60 * 1000 });
  return data;
}

/* Sidebar UI */
function toggleSidebarResponsive() {
  if (window.innerWidth <= 960) {
    document.body.classList.toggle('sidebar-mobile-open');
  } else {
    document.body.classList.toggle('sidebar-collapsed');
  }
}

function closeMobileSidebar() {
  document.body.classList.remove('sidebar-mobile-open');
}

function toggleSideGroup(listId) {
  const el = document.getElementById(listId);
  if (el) el.classList.toggle('collapsed');
}

function syncActiveNavUI() {
  document.querySelectorAll('.side-link[data-nav]').forEach(btn => {
    btn.classList.toggle('is-active', state.mode === 'browse' && btn.dataset.nav === state.view);
  });
  document.querySelectorAll('.filter-chip[data-chip]').forEach(btn => {
    btn.classList.toggle('is-active', state.mode === 'browse' && btn.dataset.chip === state.view);
  });

  document.querySelectorAll('.side-filter-item').forEach(btn => {
    const kind = btn.dataset.kind;
    const slug = btn.dataset.slug;
    const isActive = (kind === 'industry' && state.industry === slug)
      || (kind === 'lang' && state.lang === slug)
      || (kind === 'genre' && state.genre === slug);
    btn.classList.toggle('is-active', isActive);
  });
}

function populateFiltersUI(data) {
  if (!data) return;
  const industries = Array.isArray(data.industries) ? data.industries : [];
  const languages = Array.isArray(data.languages) ? data.languages : [];
  const genres = Array.isArray(data.genres) ? data.genres : [];

  if (industries.length) state.filters.industries = industries;
  if (languages.length) state.filters.languages = languages;
  if (genres.length) state.filters.genres = genres;

  const renderSideList = (elId, list, kind) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = list.map(item => `
      <button type="button" class="side-filter-item" data-kind="${kind}" data-slug="${escapeHtml(item.slug)}" onclick="applyFacetFilter('${kind}', '${escapeJs(item.slug)}')">
        <span>${escapeHtml(item.name)}</span>
        ${item.count !== null && item.count !== undefined ? `<span class="side-filter-count">${item.count}</span>` : ''}
      </button>
    `).join('');
  };

  if (state.filters.industries.length) renderSideList('sideIndustryList', state.filters.industries, 'industry');
  if (state.filters.languages.length) renderSideList('sideLanguageList', state.filters.languages, 'lang');
  if (state.filters.genres.length) renderSideList('sideGenreList', state.filters.genres, 'genre');

  state.filtersLoaded = true;
  syncActiveNavUI();
}

/* Routing */
function pushStateUrl() {
  const url = new URL(window.location.href);
  url.search = '';
  if (state.mode === 'watch' && state.watchUrl) {
    url.searchParams.set('watch', state.watchUrl);
  } else {
    if (state.view && state.view !== 'home') url.searchParams.set('view', state.view);
    if (state.query) url.searchParams.set('q', state.query);
    if (state.industry) url.searchParams.set('industry', state.industry);
    if (state.lang) url.searchParams.set('lang', state.lang);
    if (state.genre) url.searchParams.set('genre', state.genre);
    if (state.page > 1) url.searchParams.set('page', String(state.page));
    state.lastBrowseSearch = url.search;
  }
  history.pushState(null, '', url.toString());
}

function readStateFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const watch = params.get('watch');
  if (watch) {
    state.mode = 'watch';
    state.watchUrl = watch;
    return;
  }
  state.mode = 'browse';
  state.watchUrl = '';
  state.query = params.get('q') || '';
  state.view = state.query ? 'search' : (params.get('view') || 'home');
  state.industry = params.get('industry') || '';
  state.lang = params.get('lang') || '';
  state.genre = params.get('genre') || '';
  state.page = Math.max(1, Number(params.get('page')) || 1);
  const searchInput = document.getElementById('searchInput');
  if (searchInput) searchInput.value = state.query;
  toggleSearchClear();
}

function navigateToView(viewName) {
  state.mode = 'browse';
  state.view = viewName;
  state.page = 1;
  state.query = '';
  state.watchUrl = '';
  const searchInput = document.getElementById('searchInput');
  if (searchInput) searchInput.value = '';
  toggleSearchClear();

  if (viewName === 'home') {
    state.industry = '';
    state.lang = '';
    state.genre = '';
  } else if (viewName === 'industries') {
    state.lang = '';
    state.genre = '';
  } else if (viewName === 'languages') {
    state.industry = '';
    state.genre = '';
  } else if (viewName === 'genres') {
    state.industry = '';
    state.lang = '';
  }

  closeMobileSidebar();
  pushStateUrl();
  renderCurrentRoute();
}

function applyFacetFilter(kind, slug) {
  state.mode = 'browse';
  state.watchUrl = '';
  if (kind === 'industry') {
    state.view = 'industries';
    state.industry = state.industry === slug ? '' : slug;
    state.lang = '';
    state.genre = '';
  } else if (kind === 'lang') {
    state.view = 'languages';
    state.lang = state.lang === slug ? '' : slug;
    state.industry = '';
    state.genre = '';
  } else if (kind === 'genre') {
    state.view = 'genres';
    state.genre = state.genre === slug ? '' : slug;
    state.industry = '';
    state.lang = '';
  }
  state.page = 1;
  closeMobileSidebar();
  pushStateUrl();
  renderCurrentRoute();
}

function goToPage(pageNum) {
  if (!pageNum || pageNum < 1) return;
  state.page = pageNum;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  pushStateUrl();
  renderCurrentRoute();
}

const CONTINUE_KEY = 'hdplay4u_continue_watching';
const SEARCH_HISTORY_KEY = 'hdplay4u_search_history';
let searchDebounceTimer = null;
let lastSuggestItems = [];

function getCookie(name) {
  try {
    const prefix = `${name}=`;
    const parts = document.cookie.split(';');
    for (let part of parts) {
      part = part.trim();
      if (part.startsWith(prefix)) {
        return decodeURIComponent(part.slice(prefix.length));
      }
    }
  } catch { }
  return null;
}

function setCookie(name, value, days = 30) {
  try {
    const maxAge = days * 86400;
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`;
  } catch { }
}

function deleteCookie(name) {
  try {
    document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
  } catch { }
}

function getContinueWatching() {
  try {
    const raw = getCookie(CONTINUE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list.map(it => ({
      title: it.t || it.title || '',
      link: it.l || it.link || '',
      image: it.i || it.image || null,
      type: it.tp || it.type || 'movie',
      release_year: it.y || it.release_year || null,
      quality: it.q || it.quality || null
    })).filter(it => it.link && it.title);
  } catch {
    return [];
  }
}

function writeContinueCookie(items) {
  const compact = items.slice(0, 15).map(it => ({
    t: it.title,
    l: it.link,
    ...(it.image ? { i: it.image } : {}),
    tp: it.type || 'movie',
    ...(it.release_year ? { y: it.release_year } : {}),
    ...(it.quality ? { q: it.quality } : {})
  }));
  while (compact.length > 1 && encodeURIComponent(JSON.stringify(compact)).length > 3800) {
    compact.pop();
  }
  setCookie(CONTINUE_KEY, JSON.stringify(compact), 30);
}

function saveContinueWatching(entry) {
  if (!entry || !entry.link || !entry.title) return;
  try {
    const list = getContinueWatching().filter(item => item.link !== entry.link);
    list.unshift({
      title: entry.title,
      link: entry.link,
      image: entry.image || null,
      type: entry.type || (entry.link.includes('/series/') ? 'series' : 'movie'),
      release_year: entry.release_year || null,
      quality: entry.quality || null
    });
    writeContinueCookie(list);
  } catch { }
}

function getSearchHistory() {
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveSearchHistory(query) {
  const clean = (query || '').trim();
  if (!clean) return;
  try {
    const list = getSearchHistory().filter(q => q.toLowerCase() !== clean.toLowerCase());
    list.unshift(clean);
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(list.slice(0, 10)));
  } catch { }
}

function removeSearchHistoryItem(idx, e) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  try {
    const list = getSearchHistory();
    list.splice(idx, 1);
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(list));
  } catch { }
  renderSearchHistoryDropdown();
}

function clearSearchHistory(e) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  try {
    localStorage.removeItem(SEARCH_HISTORY_KEY);
  } catch { }
  closeSearchDropdown();
}

function runHistorySearch(idx) {
  const list = getSearchHistory();
  const q = list[idx];
  if (!q) return;
  const input = document.getElementById('searchInput');
  if (input) input.value = q;
  toggleSearchClear();
  submitSuggestSearch();
}

function renderSearchHistoryDropdown() {
  const dd = document.getElementById('searchDropdown');
  if (!dd) return;
  const history = getSearchHistory();
  if (history.length === 0) {
    dd.classList.remove('open');
    dd.innerHTML = '';
    return;
  }
  dd.innerHTML = history.map((q, idx) => `
    <div class="yt-suggest-item" onclick="runHistorySearch(${idx})">
      <span style="color:var(--yt-muted);font-size:0.95rem;">🕒</span>
      <div class="yt-suggest-info">
        <div class="yt-suggest-title">${escapeHtml(q)}</div>
      </div>
      <button type="button" class="yt-clear-history-btn" title="Remove" onclick="removeSearchHistoryItem(${idx}, event)">✕</button>
    </div>
  `).join('') + `
    <button type="button" class="yt-suggest-footer" onclick="clearSearchHistory(event)">
      Clear search history
    </button>
  `;
  dd.classList.add('open');
}

function removeContinueItem(link, e) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  try {
    const list = getContinueWatching().filter(item => item.link !== link);
    if (list.length === 0) deleteCookie(CONTINUE_KEY);
    else writeContinueCookie(list);
  } catch { }
  renderContinueWatching();
}

function clearContinueHistory() {
  deleteCookie(CONTINUE_KEY);
  renderContinueWatching();
}

function openContinueItem(idx) {
  const list = getContinueWatching();
  const item = list[idx];
  if (!item) return;
  state.mode = 'watch';
  state.watchUrl = item.link;
  pushStateUrl();
  renderCurrentRoute();
}

function renderContinueWatching() {
  const el = document.getElementById('continueWatchingSection');
  if (!el) return;
  const show = state.mode === 'browse' && state.view === 'home' && !state.industry && !state.lang && !state.genre && state.page === 1;
  if (!show) {
    el.innerHTML = '';
    return;
  }
  const list = getContinueWatching();
  if (list.length === 0) {
    el.innerHTML = '';
    return;
  }

  el.innerHTML = `
    <section class="yt-continue-section">
      <div class="yt-continue-head">
        <h2>Continue watching</h2>
        <button type="button" class="yt-clear-history-btn" onclick="clearContinueHistory()">Clear history</button>
      </div>
      <div class="yt-continue-row">
        ${list.map((item, idx) => {
          const thumb = item.image || FALLBACK_POSTER;
          const meta = [item.type === 'series' ? 'Series' : 'Movie', item.release_year, item.quality].filter(Boolean).join(' • ');
          return `
            <div class="yt-continue-card">
              <button type="button" class="yt-continue-remove" title="Remove from history" onclick="removeContinueItem('${escapeJs(item.link)}', event)">✕</button>
              <a class="yt-card" href="?watch=${encodeURIComponent(item.link)}" onclick="openContinueItem(${idx}); return false;">
                <div class="yt-thumb-wrap">
                  <img src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.src='${FALLBACK_POSTER}'" />
                  <span class="yt-badge-br">${escapeHtml(item.quality || 'Resume')}</span>
                </div>
                <div class="yt-card-info">
                  <div class="yt-card-text">
                    <h3 class="yt-card-title">${escapeHtml(item.title)}</h3>
                    ${meta ? `<div class="yt-card-meta">${escapeHtml(meta)}</div>` : ''}
                  </div>
                </div>
              </a>
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

function openMobileSearch() {
  document.body.classList.add('mobile-search-open');
  const input = document.getElementById('searchInput');
  if (input) setTimeout(() => input.focus(), 40);
}

function closeMobileSearch() {
  document.body.classList.remove('mobile-search-open');
  closeSearchDropdown();
}

function toggleSearchClear() {
  const input = document.getElementById('searchInput');
  const clearBtn = document.getElementById('searchClear');
  if (clearBtn && input) clearBtn.hidden = !input.value.trim();
}

function closeSearchDropdown() {
  const dd = document.getElementById('searchDropdown');
  if (dd) dd.classList.remove('open');
}

function onSearchFocus() {
  const q = document.getElementById('searchInput')?.value.trim() || '';
  if (q.length >= 3 && lastSuggestItems.length > 0) {
    document.getElementById('searchDropdown')?.classList.add('open');
  } else if (q.length < 3) {
    renderSearchHistoryDropdown();
  }
}

function onSearchInput() {
  toggleSearchClear();
  const q = document.getElementById('searchInput')?.value.trim() || '';
  const dd = document.getElementById('searchDropdown');
  if (!dd) return;

  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);

  if (q.length < 3) {
    lastSuggestItems = [];
    renderSearchHistoryDropdown();
    return;
  }

  dd.innerHTML = `<div class="yt-suggest-status">Searching "${escapeHtml(q)}"...</div>`;
  dd.classList.add('open');

  searchDebounceTimer = setTimeout(async () => {
    try {
      const data = await fetchJsonSafe(`${getApiBase()}${API_PREFIX}/search?q=${encodeURIComponent(q)}`);
      const currentQ = document.getElementById('searchInput')?.value.trim() || '';
      if (currentQ !== q) return;

      const items = (data.results || []).slice(0, 7);
      lastSuggestItems = items;
      if (items.length === 0) {
        dd.innerHTML = `<div class="yt-suggest-status">No results for "${escapeHtml(q)}"</div>`;
        return;
      }

      dd.innerHTML = items.map((item, idx) => {
        const thumb = item.backdrop || item.image || FALLBACK_POSTER;
        const sub = [item.type === 'series' ? 'Series' : 'Movie', item.release_year, item.quality].filter(Boolean).join(' • ');
        return `
          <button type="button" class="yt-suggest-item" onclick="openSuggestItem(${idx})">
            <img class="yt-suggest-thumb" src="${escapeHtml(thumb)}" alt="" onerror="this.src='${FALLBACK_POSTER}'" />
            <div class="yt-suggest-info">
              <div class="yt-suggest-title">${escapeHtml(item.title)}</div>
              <div class="yt-suggest-sub">${escapeHtml(sub)}</div>
            </div>
          </button>
        `;
      }).join('') + `
        <button type="button" class="yt-suggest-footer" onclick="submitSuggestSearch()">
          See all results for "${escapeHtml(q)}" →
        </button>
      `;
    } catch {
      dd.innerHTML = `<div class="yt-suggest-status">Failed to load suggestions</div>`;
    }
  }, 280);
}

function openSuggestItem(idx) {
  const item = lastSuggestItems[idx];
  if (!item) return;
  saveSearchHistory(item.title);
  closeSearchDropdown();
  closeMobileSearch();
  state.mode = 'watch';
  state.watchUrl = item.link;
  pushStateUrl();
  renderCurrentRoute();
}

function submitSuggestSearch() {
  closeSearchDropdown();
  closeMobileSearch();
  const q = document.getElementById('searchInput')?.value.trim() || '';
  if (!q) return;
  saveSearchHistory(q);
  state.mode = 'browse';
  state.view = 'search';
  state.query = q;
  state.page = 1;
  pushStateUrl();
  renderCurrentRoute();
}

function clearSearch() {
  const input = document.getElementById('searchInput');
  if (input) input.value = '';
  lastSuggestItems = [];
  closeSearchDropdown();
  toggleSearchClear();
  navigateToView('home');
}

function handleSearch(e) {
  e.preventDefault();
  closeSearchDropdown();
  closeMobileSearch();
  const q = document.getElementById('searchInput')?.value.trim() || '';
  if (!q) {
    navigateToView('home');
    return;
  }
  saveSearchHistory(q);
  state.mode = 'browse';
  state.view = 'search';
  state.query = q;
  state.page = 1;
  pushStateUrl();
  renderCurrentRoute();
}

/* Route Dispatcher */
async function renderCurrentRoute() {
  const browseView = document.getElementById('browseView');
  const watchView = document.getElementById('watchView');
  const videoWrap = document.getElementById('videoFrameWrap');

  if (state.mode === 'watch' && state.watchUrl) {
    document.body.classList.add('watch-mode');
    browseView.style.display = 'none';
    watchView.style.display = 'block';
    syncActiveNavUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await loadWatchPage(state.watchUrl);
  } else {
    document.body.classList.remove('watch-mode');
    watchView.style.display = 'none';
    videoWrap.innerHTML = '';
    browseView.style.display = 'block';
    document.title = 'HDPlay4u — Watch Movies & Series';
    renderContinueWatching();
    if (state.view === 'search' && state.query) {
      await loadSearch(state.query);
    } else {
      await loadCatalog();
    }
  }
}

/* Taxonomy Section for Dedicated Pages */
function renderTaxonomySection() {
  const taxEl = document.getElementById('taxonomyContainer');
  if (!taxEl) return;

  let list = [];
  let kind = '';
  let activeSlug = '';
  if (state.view === 'industries') {
    list = state.filters.industries;
    kind = 'industry';
    activeSlug = state.industry;
  } else if (state.view === 'languages') {
    list = state.filters.languages;
    kind = 'lang';
    activeSlug = state.lang;
  } else if (state.view === 'genres') {
    list = state.filters.genres;
    kind = 'genre';
    activeSlug = state.genre;
  } else {
    taxEl.innerHTML = '';
    return;
  }

  if (!list || list.length === 0) {
    taxEl.innerHTML = '';
    return;
  }

  taxEl.innerHTML = `
    <div class="taxonomy-grid">
      ${list.map(item => `
        <button type="button" class="taxonomy-card ${activeSlug === item.slug ? 'is-active' : ''}" onclick="applyFacetFilter('${kind}', '${escapeJs(item.slug)}')">
          <span>${escapeHtml(item.name)}</span>
          ${item.count !== null && item.count !== undefined ? `<span class="side-filter-count">${item.count}</span>` : ''}
        </button>
      `).join('')}
    </div>
  `;
}

function renderGridSkeleton(count = 12) {
  return Array.from({ length: count }, () => `
    <div class="yt-skeleton-card" aria-hidden="true">
      <div class="yt-skeleton-thumb yt-shimmer"></div>
      <div class="yt-skeleton-info">
        <div class="yt-skeleton-avatar yt-shimmer"></div>
        <div class="yt-skeleton-lines">
          <div class="yt-skeleton-line w-90 yt-shimmer"></div>
          <div class="yt-skeleton-line w-65 yt-shimmer"></div>
        </div>
      </div>
    </div>
  `).join('');
}

function renderUpNextSkeleton(count = 6) {
  return Array.from({ length: count }, () => `
    <div class="yt-skeleton-upnext" aria-hidden="true">
      <div class="yt-skeleton-upnext-thumb yt-shimmer"></div>
      <div class="yt-skeleton-lines">
        <div class="yt-skeleton-line w-90 yt-shimmer"></div>
        <div class="yt-skeleton-line w-45 yt-shimmer"></div>
      </div>
    </div>
  `).join('');
}

async function loadCatalog() {
  syncActiveNavUI();
  const container = document.getElementById('resultsContainer');
  const titleEl = document.getElementById('resultsTitle');
  const countEl = document.getElementById('resultsCount');
  const pagEl = document.getElementById('paginationBar');

  container.innerHTML = renderGridSkeleton(12);
  pagEl.innerHTML = '';

  let path = '/home';
  if (state.view === 'latest') path = '/latest';
  else if (state.view === 'movies') path = '/movies';
  else if (state.view === 'series') path = '/series';

  const url = new URL(`${getApiBase()}${API_PREFIX}${path}`);
  if (state.industry) url.searchParams.set('industry', state.industry);
  if (state.lang) url.searchParams.set('lang', state.lang);
  if (state.genre) url.searchParams.set('genre', state.genre);
  if (state.page > 1) url.searchParams.set('page', String(state.page));

  try {
    const data = await fetchJsonSafe(url.toString());
    if (!state.filtersLoaded) {
      populateFiltersUI(data);
    }
    renderTaxonomySection();

    const sec = data.sections?.[0];
    const items = sec?.items || [];
    state.items = items;

    const viewTitles = {
      home: 'Now playing',
      latest: 'Latest',
      movies: 'Movies',
      series: 'Series',
      industries: 'Industries',
      languages: 'Languages',
      genres: 'Genres'
    };

    titleEl.textContent = sec?.title || viewTitles[state.view] || 'Now playing';
    countEl.textContent = sec?.row_count_text || `${items.length} items${data.pagination?.total_pages > 1 ? ` · Page ${data.pagination.current_page} of ${data.pagination.total_pages}` : ''}`;

    renderPosterGrid(items);
    renderPagination(data.pagination);
  } catch (err) {
    titleEl.textContent = 'Error loading catalog';
    countEl.textContent = '0 videos';
    container.innerHTML = `
      <div class="state-box">
        <p style="color:#ff4e45;font-weight:600;">${escapeHtml(err.message)}</p>
      </div>
    `;
  }
}

async function loadSearch(query) {
  syncActiveNavUI();
  renderTaxonomySection();
  const container = document.getElementById('resultsContainer');
  const titleEl = document.getElementById('resultsTitle');
  const countEl = document.getElementById('resultsCount');
  const pagEl = document.getElementById('paginationBar');

  titleEl.textContent = `Search results for "${query}"`;
  countEl.textContent = 'Searching...';
  pagEl.innerHTML = '';
  container.innerHTML = renderGridSkeleton(12);

  if (!state.filtersLoaded) {
    fetchJsonSafe(`${getApiBase()}${API_PREFIX}/filters`).then(populateFiltersUI).catch(() => {});
  }

  const url = new URL(`${getApiBase()}${API_PREFIX}/search`);
  url.searchParams.set('q', query);
  if (state.industry) url.searchParams.set('industry', state.industry);
  if (state.lang) url.searchParams.set('lang', state.lang);
  if (state.genre) url.searchParams.set('genre', state.genre);
  if (state.page > 1) url.searchParams.set('page', String(state.page));

  try {
    const data = await fetchJsonSafe(url.toString());
    const items = data.results || [];
    state.items = items;
    countEl.textContent = `${items.length} results${data.pagination?.total_pages > 1 ? ` · Page ${data.pagination.current_page} of ${data.pagination.total_pages}` : ''}`;
    renderPosterGrid(items);
    renderPagination(data.pagination || { current_page: 1, total_pages: 1, has_prev: false, has_next: false });
  } catch (err) {
    countEl.textContent = '0 results';
    container.innerHTML = `
      <div class="state-box">
        <p style="color:#ff4e45;font-weight:600;">${escapeHtml(err.message)}</p>
      </div>
    `;
  }
}

/* YouTube 16:9 Video Cards */
function renderPosterGrid(items) {
  const container = document.getElementById('resultsContainer');
  if (!items || items.length === 0) {
    container.innerHTML = `
      <div class="state-box">
        <p>No movies or series found.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = items.map((item, idx) => {
    const thumb = item.backdrop || item.image || FALLBACK_POSTER;
    const langs = Array.isArray(item.languages) ? item.languages.slice(0, 3).map(l => String(l).toUpperCase()).join(', ') : '';
    const brBadge = item.season_tag || item.quality || (item.type === 'series' ? 'SERIES' : 'HD');
    const metaLine = [item.type === 'series' ? 'Series' : 'Movie', item.release_year, langs].filter(Boolean).join(' • ');

    return `
      <a class="yt-card" href="?watch=${encodeURIComponent(item.link)}" onclick="openWatchPage(${idx}); return false;" aria-label="${escapeHtml(item.title)}">
        <div class="yt-thumb-wrap">
          <img src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.src='${FALLBACK_POSTER}'" />
          ${item.age_rating ? `<span class="yt-badge-tl">${escapeHtml(item.age_rating)}</span>` : ''}
          <span class="yt-badge-br">${escapeHtml(brBadge)}</span>
        </div>
        <div class="yt-card-info">
          <span class="yt-avatar">${escapeHtml((item.title || 'H').charAt(0).toUpperCase())}</span>
          <div class="yt-card-text">
            <h3 class="yt-card-title">${escapeHtml(item.title)}</h3>
            <div class="yt-card-meta">HDPlay4u</div>
            ${metaLine ? `<div class="yt-card-meta">${escapeHtml(metaLine)}</div>` : ''}
          </div>
        </div>
      </a>
    `;
  }).join('');
}

function renderPagination(pag) {
  const pagEl = document.getElementById('paginationBar');
  if (!pag) {
    pagEl.innerHTML = '';
    return;
  }

  const cur = Math.max(1, Number(pag.current_page) || 1);
  const total = Math.max(1, Number(pag.total_pages) || 1);
  const btns = [];

  btns.push(`<button type="button" class="page-btn" ${cur <= 1 ? 'disabled' : ''} onclick="goToPage(${cur - 1})">← Previous</button>`);

  let start = Math.max(1, cur - 1);
  let end = Math.min(total, start + 3);
  if (end - start < 3) {
    start = Math.max(1, end - 3);
  }

  if (start > 1) {
    btns.push(`<button type="button" class="page-btn" onclick="goToPage(1)">1</button>`);
    if (start > 2) btns.push(`<span style="color:var(--yt-muted);padding:0 4px;">…</span>`);
  }

  for (let p = start; p <= end; p++) {
    btns.push(`<button type="button" class="page-btn ${p === cur ? 'is-active' : ''}" onclick="goToPage(${p})">${p}</button>`);
  }

  if (end < total) {
    if (end < total - 1) btns.push(`<span style="color:var(--yt-muted);padding:0 4px;">…</span>`);
    btns.push(`<button type="button" class="page-btn" onclick="goToPage(${total})">${total}</button>`);
  }

  btns.push(`<button type="button" class="page-btn" ${cur >= total ? 'disabled' : ''} onclick="goToPage(${cur + 1})">Next →</button>`);
  pagEl.innerHTML = btns.join('');
}

/* Unified YouTube Watch Page */
function openWatchPage(idx) {
  const item = state.items[idx];
  if (!item) return;
  state.mode = 'watch';
  state.watchUrl = item.link;
  pushStateUrl();
  renderCurrentRoute();
}

function goBackFromWatch() {
  state.mode = 'browse';
  state.watchUrl = '';
  const url = new URL(window.location.href);
  url.search = state.lastBrowseSearch || '';
  history.pushState(null, '', url.toString());
  readStateFromUrl();
  renderCurrentRoute();
}

let upNextState = {
  currentUrl: '',
  items: [],
  visibleCount: 12,
  page: 1,
  hasNext: true,
  loading: false,
  observer: null
};

function openUpNextItem(idx) {
  const item = upNextState.items[idx];
  if (!item) return;
  state.mode = 'watch';
  state.watchUrl = item.link;
  pushStateUrl();
  renderCurrentRoute();
}

function buildUpNextApiUrl(pageNum) {
  let path = '/home';
  if (state.view === 'latest') path = '/latest';
  else if (state.view === 'movies') path = '/movies';
  else if (state.view === 'series') path = '/series';
  else if (state.view === 'search' && state.query) path = '/search';

  const url = new URL(`${getApiBase()}${API_PREFIX}${path}`);
  if (path === '/search') url.searchParams.set('q', state.query);
  if (state.industry) url.searchParams.set('industry', state.industry);
  if (state.lang) url.searchParams.set('lang', state.lang);
  if (state.genre) url.searchParams.set('genre', state.genre);
  if (pageNum > 1) url.searchParams.set('page', String(pageNum));
  return url.toString();
}

function setupUpNextObserver() {
  if (upNextState.observer) {
    upNextState.observer.disconnect();
    upNextState.observer = null;
  }
  const btn = document.getElementById('upNextLoadMoreBtn');
  if (!btn || typeof IntersectionObserver === 'undefined') return;

  upNextState.observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting && !upNextState.loading) {
        loadMoreUpNext();
      }
    }
  }, { rootMargin: '140px' });

  upNextState.observer.observe(btn);
}

function renderUpNextList() {
  const upNextEl = document.getElementById('upNextList');
  if (!upNextEl) return;

  const visibleItems = upNextState.items.slice(0, upNextState.visibleCount);
  if (visibleItems.length === 0 && !upNextState.loading) {
    upNextEl.innerHTML = `<div style="color:var(--yt-muted);font-size:0.85rem;">No related items found.</div>`;
    return;
  }

  const cardsHtml = visibleItems.map((item, idx) => {
    const thumb = item.backdrop || item.image || FALLBACK_POSTER;
    const meta = [item.type === 'series' ? 'Series' : 'Movie', item.release_year].filter(Boolean).join(' • ');
    return `
      <a class="yt-upnext-card" href="?watch=${encodeURIComponent(item.link)}" onclick="openUpNextItem(${idx}); return false;">
        <div class="yt-upnext-thumb">
          <img src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.src='${FALLBACK_POSTER}'" />
          ${item.season_tag ? `<span class="yt-badge-br">${escapeHtml(item.season_tag)}</span>` : ''}
        </div>
        <div class="yt-upnext-info">
          <h4 class="yt-upnext-title">${escapeHtml(item.title)}</h4>
          <div class="yt-upnext-meta">HDPlay4u</div>
          ${meta ? `<div class="yt-upnext-meta">${escapeHtml(meta)}</div>` : ''}
        </div>
      </a>
    `;
  }).join('');

  const canLoadMore = upNextState.visibleCount < upNextState.items.length || upNextState.hasNext;
  const loadingSkeletons = upNextState.loading ? renderUpNextSkeleton(3) : '';
  const loadMoreHtml = canLoadMore ? `
    <button type="button" class="yt-load-more-btn" id="upNextLoadMoreBtn" ${upNextState.loading ? 'disabled' : ''} onclick="loadMoreUpNext()">
      ${upNextState.loading ? 'Loading more...' : 'Load more'}
    </button>
  ` : '';

  upNextEl.innerHTML = cardsHtml + loadingSkeletons + loadMoreHtml;
  if (canLoadMore && !upNextState.loading) {
    setupUpNextObserver();
  }
}

async function loadMoreUpNext() {
  if (upNextState.loading) return;

  // If buffered items remain, reveal next 12 immediately
  if (upNextState.visibleCount < upNextState.items.length) {
    upNextState.visibleCount += 12;
    renderUpNextList();
    return;
  }

  if (!upNextState.hasNext) return;

  upNextState.loading = true;
  renderUpNextList();

  try {
    const nextPage = upNextState.page + 1;
    const data = await fetchJsonSafe(buildUpNextApiUrl(nextPage));
    const fetched = (data.results || data.sections?.[0]?.items || []).filter(it => it.link !== upNextState.currentUrl);
    const seen = new Set(upNextState.items.map(i => i.link));
    for (const it of fetched) {
      if (!seen.has(it.link)) {
        seen.add(it.link);
        upNextState.items.push(it);
      }
    }
    upNextState.page = nextPage;
    upNextState.hasNext = Boolean(data.pagination?.has_next);
    upNextState.visibleCount += 12;
  } catch {
    upNextState.hasNext = false;
  } finally {
    upNextState.loading = false;
    renderUpNextList();
  }
}

async function renderUpNext(currentUrl) {
  const initial = (state.items || []).filter(it => it.link !== currentUrl);
  upNextState.currentUrl = currentUrl;
  upNextState.items = [...initial];
  upNextState.visibleCount = 12;
  upNextState.page = state.page || 1;
  upNextState.hasNext = true;
  upNextState.loading = false;

  if (upNextState.items.length === 0) {
    const upNextEl = document.getElementById('upNextList');
    if (upNextEl) upNextEl.innerHTML = renderUpNextSkeleton(6);
    upNextState.page = 0;
    await loadMoreUpNext();
  } else {
    renderUpNextList();
  }
}

async function loadWatchPage(targetUrl) {
  const videoWrap = document.getElementById('videoFrameWrap');
  const titleEl = document.getElementById('watchTitle');
  const badgeEl = document.getElementById('watchTypeBadge');
  const metadataSection = document.getElementById('metadataSection');

  if (!state.filtersLoaded) {
    fetchJsonSafe(`${getApiBase()}${API_PREFIX}/filters`).then(populateFiltersUI).catch(() => {});
  }

  renderUpNext(targetUrl);
  titleEl.innerHTML = `<span class="yt-skeleton-line w-65 yt-shimmer" style="display:inline-block;height:22px;"></span>`;
  metadataSection.innerHTML = `<div class="yt-skeleton-desc yt-shimmer"></div>`;
  badgeEl.textContent = 'Loading...';
  videoWrap.innerHTML = `<div class="yt-skeleton-player yt-shimmer"></div>`;

  try {
    const data = await fetchJsonSafe(`${getApiBase()}${API_PREFIX}/streams?url=${encodeURIComponent(targetUrl)}`);
    const embedUrl = data.embed_url || data.embed_player?.url || data.streams?.[0]?.link;
    const title = data.title || data.metadata?.title || 'HDPlay4u Stream';

    document.title = `${title} — HDPlay4u`;
    titleEl.textContent = title;
    const mediaLabel = targetUrl.includes('/series/') ? 'Series' : 'Movie';
    const directors = Array.isArray(data.metadata?.directors) ? data.metadata.directors.filter(Boolean) : [];
    badgeEl.textContent = directors.length > 0 ? `${mediaLabel} • ${directors.join(', ')}` : mediaLabel;

    if (!embedUrl) {
      videoWrap.innerHTML = `<div class="player-placeholder">Embed player not available for this title.</div>`;
    } else {
      videoWrap.innerHTML = `
        <iframe
          src="${escapeHtml(embedUrl)}"
          allowfullscreen
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          title="${escapeHtml(title)}">
        </iframe>
      `;
    }

    saveContinueWatching({
      title,
      link: targetUrl,
      image: data.metadata?.backdrop || data.thumbnail_image || data.metadata?.poster,
      type: targetUrl.includes('/series/') ? 'series' : 'movie',
      release_year: data.metadata?.release_year,
      quality: data.metadata?.quality
    });

    renderMetadataBanner(data.metadata, {
      title,
      image: data.thumbnail_image
    });
  } catch (err) {
    videoWrap.innerHTML = `<div class="player-placeholder" style="color:#ff4e45;">${escapeHtml(err.message)}</div>`;
  }
}

function toggleWatchDesc() {
  const box = document.getElementById('ytDescBox');
  const btn = document.getElementById('ytMoreBtn');
  if (!box || !btn) return;
  const collapsed = box.classList.toggle('is-collapsed');
  btn.textContent = collapsed ? '...more' : 'Show less';
}

function renderMetadataBanner(meta, fallbackItem) {
  const metadataSection = document.getElementById('metadataSection');
  const title = meta?.title || fallbackItem?.title || 'Untitled';
  const poster = meta?.poster || fallbackItem?.image || FALLBACK_POSTER;
  const tagline = meta?.tagline || '';
  const synopsis = meta?.synopsis || fallbackItem?.overview || '';
  const year = meta?.release_year || fallbackItem?.release_year;
  const rating = meta?.rating;
  const userScore = meta?.user_score_percent;
  const voteCount = meta?.vote_count;
  const contentRating = meta?.content_rating;
  const duration = meta?.duration || (meta?.runtime_minutes ? `${meta.runtime_minutes} min` : null);
  const quality = meta?.quality;
  const genres = Array.isArray(meta?.genres) ? meta.genres : [];
  const langs = Array.isArray(meta?.languages) ? meta.languages : [];
  const directors = Array.isArray(meta?.directors) ? meta.directors : [];
  const cast = Array.isArray(meta?.cast) ? meta.cast : [];
  const keywords = Array.isArray(meta?.keywords) ? meta.keywords : [];

  const scoreText = rating
    ? `★ ${rating}${userScore ? ` (${userScore}% User Score` : ''}${voteCount ? ` • ${voteCount} votes` : ''}${userScore ? ')' : ''}`
    : '';

  const castHtml = cast.length > 0 ? `
    <div class="yt-desc-extra" onclick="event.stopPropagation()">
      <div class="yt-meta-line"><span class="yt-meta-label">Top Billed Cast:</span></div>
      <div class="yt-cast-row">
        ${cast.map(c => {
          const name = typeof c === 'string' ? c : (c.name || '');
          const charName = typeof c === 'object' ? (c.character || '') : '';
          const photo = typeof c === 'object' && c.profile_url ? c.profile_url : FALLBACK_POSTER;
          return `
            <div class="yt-cast-chip">
              <img class="yt-cast-avatar" src="${escapeHtml(photo)}" alt="${escapeHtml(name)}" onerror="this.src='${FALLBACK_POSTER}'" />
              <div style="min-width:0;">
                <div class="yt-cast-name">${escapeHtml(name)}</div>
                ${charName ? `<div class="yt-cast-char">${escapeHtml(charName)}</div>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const kwHtml = keywords.length > 0 ? `
    <div class="yt-desc-extra">
      <div class="yt-keywords-wrap">
        ${keywords.slice(0, 14).map(k => `<span class="yt-kw-tag">#${escapeHtml(k)}</span>`).join('')}
      </div>
    </div>
  ` : '';

  metadataSection.innerHTML = `
    <div class="yt-desc-box is-collapsed" id="ytDescBox" onclick="toggleWatchDesc()">
      <div class="yt-desc-body">
        <img class="meta-poster" src="${escapeHtml(poster)}" alt="${escapeHtml(title)}" onerror="this.src='${FALLBACK_POSTER}'" />
        <div style="flex:1;min-width:0;">
          <div class="meta-badges">
            ${year ? `<span class="meta-badge accent">${escapeHtml(year)}</span>` : ''}
            ${quality ? `<span class="meta-badge accent">${escapeHtml(quality)}</span>` : ''}
            ${contentRating ? `<span class="meta-badge">${escapeHtml(contentRating)}</span>` : ''}
            ${scoreText ? `<span class="meta-badge">${escapeHtml(scoreText)}</span>` : ''}
            ${duration ? `<span class="meta-badge">⏱ ${escapeHtml(duration)}</span>` : ''}
            ${genres.map(g => `<span class="meta-badge">${escapeHtml(g)}</span>`).join('')}
            ${langs.map(l => `<span class="meta-badge">${escapeHtml(l)}</span>`).join('')}
          </div>
          ${tagline ? `<p class="yt-meta-tagline">"${escapeHtml(tagline)}"</p>` : ''}
          ${synopsis ? `<p class="meta-synopsis">${escapeHtml(synopsis)}</p>` : ''}
          ${directors.length ? `<div class="yt-meta-line yt-desc-extra"><span class="yt-meta-label">Director:</span>${escapeHtml(directors.join(', '))}</div>` : ''}
          ${castHtml}
          ${kwHtml}
        </div>
      </div>
      <button type="button" class="yt-more-btn" id="ytMoreBtn">...more</button>
    </div>
  `;
}

document.addEventListener('click', (e) => {
  const wrap = document.getElementById('searchWrap');
  if (wrap && !wrap.contains(e.target)) {
    closeSearchDropdown();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeSearchDropdown();
    closeMobileSearch();
    closeMobileSidebar();
  }
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 960) {
    closeMobileSidebar();
  }
  if (window.innerWidth > 640) {
    document.body.classList.remove('mobile-search-open');
  }
});

window.addEventListener('popstate', () => {
  readStateFromUrl();
  renderCurrentRoute();
});

const THEME_KEY = 'hdplay4u_theme';

function applyTheme(theme) {
  const isDark = theme === 'dark';
  if (isDark) {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  const meta = document.getElementById('metaThemeColor');
  if (meta) meta.setAttribute('content', isDark ? '#0f0f0f' : '#ffffff');

  const btn = document.getElementById('themeToggleBtn');
  if (btn) {
    btn.title = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
    btn.setAttribute('aria-label', btn.title);
    btn.innerHTML = isDark
      ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1zm18 0h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1s.45 1 1 1zM11 2v2c0 .55.45 1 1 1s1-.45 1-1V2c0-.55-.45-1-1-1s-1 .45-1 1zm0 18v2c0 .55.45 1 1 1s1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1zM5.99 4.58a.996.996 0 00-1.41 0 .996.996 0 000 1.41l1.06 1.06c.39.39 1.03.39 1.41 0s.39-1.03 0-1.41L5.99 4.58zm12.37 12.37a.996.996 0 00-1.41 0 .996.996 0 000 1.41l1.06 1.06c.39.39 1.03.39 1.41 0a.996.996 0 000-1.41l-1.06-1.06zm1.06-10.96a.996.996 0 000-1.41.996.996 0 00-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06zM7.05 18.36a.996.996 0 000-1.41.996.996 0 00-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06z"></path></svg>`
      : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 109 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 01-4.4 2.26 5.403 5.403 0 01-3.14-9.8c-.44-.06-.9-.1-1.36-.1z"></path></svg>`;
  }
}

function toggleTheme() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const next = isDark ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch { }
  applyTheme(next);
}

let deferredPwaPrompt = null;

function initPwa() {
  const btn = document.getElementById('pwaInstallBtn');
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone && btn) {
    btn.style.display = 'none';
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPwaPrompt = e;
    if (btn) btn.style.display = 'flex';
  });

  window.addEventListener('appinstalled', () => {
    deferredPwaPrompt = null;
    if (btn) btn.style.display = 'none';
  });
}

async function installPwaApp() {
  closeMobileSidebar();
  if (deferredPwaPrompt) {
    deferredPwaPrompt.prompt();
    try {
      await deferredPwaPrompt.userChoice;
    } catch { }
    deferredPwaPrompt = null;
    return;
  }
  alert('To install this app: open your browser menu (⋮ or Share) and tap "Install app" or "Add to Home Screen".');
}

document.addEventListener('DOMContentLoaded', () => {
  let saved = 'light';
  try { saved = localStorage.getItem(THEME_KEY) || 'light'; } catch { }
  applyTheme(saved);
  initPwa();
  readStateFromUrl();
  renderCurrentRoute();
});
