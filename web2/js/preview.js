const API_PREFIX = '/api';
const FALLBACK_POSTER = 'https://via.placeholder.com/640x360/181818/aaaaaa?text=No+Thumbnail';

const state = {
  mode: 'browse', // 'browse' | 'watch'
  view: 'home',   // 'home' | 'latest' | 'movies' | 'series' | 'industries' | 'languages' | 'genres' | 'search'
  industry: '',
  lang: '',
  genre: '',
  collectionId: '',
  page: 1,
  query: '',
  items: [],
  filters: { industries: [], languages: [], genres: [], collections: [] },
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

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMG_BASE = 'https://image.tmdb.org/t/p';
const TMDB_STORAGE_KEY = 'hdplay4u_tmdb_thumb_v3';
const tmdbMemCache = new Map();

function getTmdbApiKey() {
  return window.HDPLAY4U_TMDB_API_KEY || '';
}

function cleanTitleForTmdb(rawTitle) {
  return String(rawTitle || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:19|20)\d{2}\)/g, ' ')
    .replace(/\b(?:480p|720p|1080p|2160p|4K|HD|HDRip|WEB-DL|BluRay|Hindi|English|Dual Audio)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTmdbCacheKey(title, type) {
  const norm = cleanTitleForTmdb(title).toLowerCase();
  const kind = type === 'series' || type === 'tv' ? 'tv' : 'movie';
  return `${kind}:${norm}`;
}

function readTmdbLocalCache(key) {
  if (tmdbMemCache.has(key)) return tmdbMemCache.get(key);
  try {
    const raw = localStorage.getItem(TMDB_STORAGE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    const entry = obj && obj[key];
    if (entry && entry.exp > Date.now()) {
      tmdbMemCache.set(key, entry.val);
      return entry.val;
    }
  } catch { }
  return null;
}

function writeTmdbLocalCache(key, val) {
  tmdbMemCache.set(key, val);
  try {
    const raw = localStorage.getItem(TMDB_STORAGE_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    const keys = Object.keys(obj);
    if (keys.length > 160) {
      delete obj[keys[0]];
    }
    obj[key] = { val, exp: Date.now() + 24 * 60 * 60 * 1000 };
    localStorage.setItem(TMDB_STORAGE_KEY, JSON.stringify(obj));
  } catch { }
}

function pickPreferredTmdbImage(list, fallbackPath = null) {
  if (!Array.isArray(list) || list.length === 0) return fallbackPath;
  const sortBest = (arr) => arr.slice().sort((a, b) => ((b.vote_average || 0) - (a.vote_average || 0)) || ((b.vote_count || 0) - (a.vote_count || 0)));
  const enList = sortBest(list.filter(img => img?.file_path && img.iso_639_1 === 'en'));
  if (enList.length > 0) return enList[0].file_path;
  const noLangList = sortBest(list.filter(img => img?.file_path && (img.iso_639_1 === null || img.iso_639_1 === '')));
  if (noLangList.length > 0) return noLangList[0].file_path;
  return fallbackPath;
}

async function tmdbSearchItem(title, typeHint = 'movie') {
  const apiKey = getTmdbApiKey();
  if (!apiKey || !title) return null;
  const cacheKey = getTmdbCacheKey(title, typeHint);
  const cached = readTmdbLocalCache(cacheKey);
  if (cached !== null) return cached;

  const clean = cleanTitleForTmdb(title);
  if (!clean) return null;

  const endpoint = (typeHint === 'series' || typeHint === 'tv') ? 'search/tv' : 'search/movie';
  try {
    let data = await fetchJsonSafe(`${TMDB_BASE_URL}/${endpoint}?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(clean)}&include_adult=false`);
    let match = (data.results || []).find(r => r.backdrop_path || r.poster_path) || data.results?.[0];
    let mediaType = (typeHint === 'series' || typeHint === 'tv') ? 'tv' : 'movie';

    if (!match) {
      data = await fetchJsonSafe(`${TMDB_BASE_URL}/search/multi?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(clean)}&include_adult=false`);
      match = (data.results || []).find(r => (r.media_type === 'movie' || r.media_type === 'tv') && (r.backdrop_path || r.poster_path));
      if (match?.media_type) mediaType = match.media_type;
    }

    if (!match) {
      writeTmdbLocalCache(cacheKey, false);
      return null;
    }

    let chosenBackdrop = match.backdrop_path || null;
    let chosenPoster = match.poster_path || null;
    let studioName = '';
    let studioLogo = null;
    try {
      const detailData = await fetchJsonSafe(`${TMDB_BASE_URL}/${mediaType}/${match.id}?api_key=${encodeURIComponent(apiKey)}&append_to_response=images&include_image_language=en,null`);
      chosenBackdrop = pickPreferredTmdbImage(detailData?.images?.backdrops, chosenBackdrop);
      chosenPoster = pickPreferredTmdbImage(detailData?.images?.posters, chosenPoster);
      const studioObj = (Array.isArray(detailData?.networks) && detailData.networks[0])
        || (Array.isArray(detailData?.production_companies) && detailData.production_companies[0])
        || null;
      if (studioObj?.name) studioName = String(studioObj.name).trim();
      if (studioObj?.logo_path) studioLogo = `${TMDB_IMG_BASE}/w92${studioObj.logo_path}`;
    } catch { }

    const result = {
      tmdb_id: match.id,
      media_type: mediaType,
      backdrop: chosenBackdrop ? `${TMDB_IMG_BASE}/w780${chosenBackdrop}` : null,
      poster: chosenPoster ? `${TMDB_IMG_BASE}/w500${chosenPoster}` : null,
      studio: studioName || null,
      studio_logo: studioLogo,
      release_year: (match.release_date || match.first_air_date || '').slice(0, 4) || null,
      rating: match.vote_average ? Number(match.vote_average).toFixed(1) : null,
      overview: match.overview || ''
    };
    writeTmdbLocalCache(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}

async function tmdbFetchFullDetails(title, typeHint = 'movie', knownTmdbId = null) {
  const apiKey = getTmdbApiKey();
  if (!apiKey) return null;
  let tmdbId = knownTmdbId;
  let mediaType = (typeHint === 'series' || typeHint === 'tv') ? 'tv' : 'movie';

  if (!tmdbId && title) {
    const found = await tmdbSearchItem(title, typeHint);
    if (!found || !found.tmdb_id) return null;
    tmdbId = found.tmdb_id;
    mediaType = found.media_type || mediaType;
  }
  if (!tmdbId) return null;

  try {
    const d = await fetchJsonSafe(`${TMDB_BASE_URL}/${mediaType}/${tmdbId}?api_key=${encodeURIComponent(apiKey)}&append_to_response=credits,videos,keywords,images&include_image_language=en,null`);
    const chosenPoster = pickPreferredTmdbImage(d.images?.posters, d.poster_path);
    const chosenBackdrop = pickPreferredTmdbImage(d.images?.backdrops, d.backdrop_path);
    const directors = (d.credits?.crew || [])
      .filter(c => c.job === 'Director')
      .map(c => c.name)
      .slice(0, 3);
    const cast = (d.credits?.cast || []).slice(0, 12).map(c => ({
      name: c.name,
      character: c.character || '',
      profile_url: c.profile_path ? `${TMDB_IMG_BASE}/w185${c.profile_path}` : null
    }));
    const rawKw = d.keywords?.keywords || d.keywords?.results || [];
    const keywords = rawKw.slice(0, 14).map(k => k.name).filter(Boolean);
    const ytTrailer = (d.videos?.results || []).find(v => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'));
    const runtime = d.runtime || (Array.isArray(d.episode_run_time) ? d.episode_run_time[0] : null);
    const voteAvg = d.vote_average ? Number(d.vote_average) : 0;

    const studioObj = (Array.isArray(d.networks) && d.networks[0])
      || (Array.isArray(d.production_companies) && d.production_companies[0])
      || null;

    return {
      tmdb_id: d.id,
      title: d.title || d.name || '',
      poster: chosenPoster ? `${TMDB_IMG_BASE}/w500${chosenPoster}` : null,
      backdrop: chosenBackdrop ? `${TMDB_IMG_BASE}/w1280${chosenBackdrop}` : null,
      studio: studioObj?.name ? String(studioObj.name).trim() : null,
      studio_logo: studioObj?.logo_path ? `${TMDB_IMG_BASE}/w92${studioObj.logo_path}` : null,
      tagline: d.tagline || '',
      synopsis: d.overview || '',
      release_year: (d.release_date || d.first_air_date || '').slice(0, 4) || null,
      rating: voteAvg > 0 ? voteAvg.toFixed(1) : null,
      user_score_percent: voteAvg > 0 ? Math.round(voteAvg * 10) : null,
      vote_count: d.vote_count || null,
      duration: runtime ? `${runtime} min` : null,
      genres: (d.genres || []).map(g => g.name).filter(Boolean),
      directors,
      cast,
      keywords,
      trailer_youtube_id: ytTrailer?.key || null
    };
  } catch {
    return null;
  }
}

async function hydrateImagesWithTmdb(items, containerSelector, reqId = routeRequestSeq) {
  if (!getTmdbApiKey() || !Array.isArray(items) || items.length === 0) return;
  const container = document.querySelector(containerSelector);
  if (!container) return;

  const queue = items.map((item, idx) => ({ item, idx })).filter(({ item }) => {
    if (!item?.title) return false;
    const key = getTmdbCacheKey(item.title, item.type);
    const cached = readTmdbLocalCache(key);
    return cached === null;
  });
  if (queue.length === 0) return;
  const CONCURRENCY = 3;

  async function worker() {
    while (queue.length > 0) {
      if (reqId !== routeRequestSeq) return;
      const next = queue.shift();
      if (!next) return;
      const { item } = next;
      const tmdb = await tmdbSearchItem(item.title, item.type);
      if (!tmdb || reqId !== routeRequestSeq) continue;

      const bestImg = tmdb.backdrop || tmdb.poster;
      const key = getTmdbCacheKey(item.title, item.type);
      const escKey = CSS.escape(key);
      requestAnimationFrame(() => {
        if (reqId !== routeRequestSeq) return;
        if (bestImg) {
          item.backdrop = bestImg;
          container.querySelectorAll(`img[data-tmdb-key="${escKey}"]`).forEach(img => {
            if (img.src !== bestImg) img.src = bestImg;
          });
        }
        if (tmdb.studio) {
          item.studio = tmdb.studio;
          item.studio_logo = tmdb.studio_logo || null;
          container.querySelectorAll(`[data-tmdb-studio="${escKey}"]`).forEach(el => {
            el.textContent = tmdb.studio;
          });
          container.querySelectorAll(`[data-tmdb-avatar="${escKey}"]`).forEach(av => {
            if (tmdb.studio_logo) {
              av.innerHTML = `<img src="${escapeHtml(tmdb.studio_logo)}" alt="${escapeHtml(tmdb.studio)}" loading="lazy" decoding="async" />`;
            } else {
              av.textContent = tmdb.studio.charAt(0).toUpperCase();
            }
          });
        }
      });
      if (tmdb.release_year && !item.release_year) {
        item.release_year = tmdb.release_year;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()));
}

const pageCache = new Map();
const inFlightFetches = new Map();
const PAGE_CACHE_MAX = 80;
const API_PERSIST_KEY = 'hdplay4u_api_cache_v1';
const API_PERSIST_MAX = 36;

function getCachePolicy(url) {
  if (url.includes('/api/streams')) {
    return { freshMs: 2 * 60 * 1000, staleMs: 2 * 60 * 1000, persist: false };
  }
  if (url.includes('/api/genres') || url.includes('/api/collections') || url.includes('/api/details') || url.includes('/api/episodes') || url.includes('api.themoviedb.org')) {
    return { freshMs: 30 * 60 * 1000, staleMs: 24 * 60 * 60 * 1000, persist: true };
  }
  return { freshMs: 10 * 60 * 1000, staleMs: 6 * 60 * 60 * 1000, persist: true };
}

function readPersistentApiCache(url) {
  try {
    const raw = localStorage.getItem(API_PERSIST_KEY);
    if (!raw) return null;
    const store = JSON.parse(raw);
    const entry = store && store[url];
    if (entry && typeof entry.savedAt === 'number' && entry.data !== undefined) {
      return entry;
    }
  } catch { }
  return null;
}

function writePersistentApiCache(url, data, savedAt) {
  try {
    const raw = localStorage.getItem(API_PERSIST_KEY);
    const store = raw ? JSON.parse(raw) : {};
    store[url] = { data, savedAt };
    const entries = Object.entries(store);
    if (entries.length > API_PERSIST_MAX) {
      entries.sort((a, b) => (a[1]?.savedAt || 0) - (b[1]?.savedAt || 0));
      while (entries.length > API_PERSIST_MAX) {
        const oldest = entries.shift();
        if (oldest) delete store[oldest[0]];
      }
    }
    localStorage.setItem(API_PERSIST_KEY, JSON.stringify(store));
  } catch { }
}

function storeApiCache(url, data, policy) {
  const now = Date.now();
  if (pageCache.size >= PAGE_CACHE_MAX) {
    const oldest = pageCache.keys().next().value;
    if (oldest) pageCache.delete(oldest);
  }
  pageCache.set(url, { data, savedAt: now });
  if (policy.persist) {
    writePersistentApiCache(url, data, now);
  }
}

async function fetchAndCacheNetwork(url, policy) {
  if (inFlightFetches.has(url)) {
    return inFlightFetches.get(url);
  }
  const promise = (async () => {
    try {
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
      storeApiCache(url, data, policy);
      return data;
    } finally {
      inFlightFetches.delete(url);
    }
  })();
  inFlightFetches.set(url, promise);
  return promise;
}

async function fetchJsonSafe(url) {
  const policy = getCachePolicy(url);
  const now = Date.now();

  let entry = pageCache.get(url);
  if (!entry && policy.persist) {
    entry = readPersistentApiCache(url);
    if (entry) pageCache.set(url, entry);
  }

  if (entry) {
    const age = now - (entry.savedAt || 0);
    if (age < policy.freshMs) {
      return entry.data;
    }
    if (age < policy.staleMs) {
      // YouTube-style Stale-While-Revalidate: return instantly and refresh silently
      fetchAndCacheNetwork(url, policy).catch(() => {});
      return entry.data;
    }
  }

  return fetchAndCacheNetwork(url, policy);
}

/* Sidebar UI */
function toggleSidebarResponsive(e) {
  if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
  if (window.innerWidth <= 960 || document.body.classList.contains('watch-mode') || state.mode === 'watch') {
    document.body.classList.remove('sidebar-collapsed');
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
  document.querySelectorAll('.yt-bottom-btn[data-nav]').forEach(btn => {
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
      || (kind === 'genre' && state.genre === slug)
      || (kind === 'collection' && state.collectionId === slug);
    btn.classList.toggle('is-active', isActive);
  });
}

function normalizeFilterList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map(item => {
      if (typeof item === 'string') return { slug: item, name: item };
      const slug = item.slug || item.id || item.name || '';
      const name = item.name || item.id || item.slug || '';
      return { slug, name, count: item.count };
    })
    .filter(item => item.slug && item.slug.toLowerCase() !== 'all');
}

async function ensureFiltersLoaded(homeData = null) {
  if (state.filtersLoaded) return;
  try {
    const [genresRes, colRes] = await Promise.allSettled([
      fetchJsonSafe(`${getApiBase()}${API_PREFIX}/genres`),
      fetchJsonSafe(`${getApiBase()}${API_PREFIX}/collections`)
    ]);
    const genresData = genresRes.status === 'fulfilled' ? genresRes.value : {};
    const colData = colRes.status === 'fulfilled' ? colRes.value : {};
    const mf = genresData?.movie_filters || {};
    const tf = genresData?.tv_filters || {};
    const industries = normalizeFilterList(mf.country || tf.country || []);
    const genres = normalizeFilterList(mf.genre || tf.genre || []);
    const languages = normalizeFilterList(homeData?.languages || mf.language || tf.language || []);
    const collections = (Array.isArray(colData?.collections) ? colData.collections : []).map(c => ({
      slug: String(c.id || ''),
      name: c.title || 'Collection',
      count: c.count
    })).filter(c => c.slug);
    populateFiltersUI({ industries, languages, genres, collections });
  } catch {
    if (homeData) populateFiltersUI(homeData);
  }
}

function populateFiltersUI(data) {
  if (!data) return;
  const industries = normalizeFilterList(data.industries);
  const languages = normalizeFilterList(data.languages);
  const genres = normalizeFilterList(data.genres);
  const collections = Array.isArray(data.collections) ? data.collections : [];

  if (industries.length) state.filters.industries = industries;
  if (languages.length) state.filters.languages = languages;
  if (genres.length) state.filters.genres = genres;
  if (collections.length) state.filters.collections = collections;

  const renderSideList = (elId, list, kind) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = list.map(item => `
      <button type="button" class="side-filter-item" data-kind="${kind}" data-slug="${escapeHtml(item.slug)}" onclick="applyFacetFilter('${kind}', '${escapeJs(item.slug)}')">
        <span>${escapeHtml(item.name)}</span>
      </button>
    `).join('');
  };

  if (state.filters.collections.length) renderSideList('sideCollectionList', state.filters.collections, 'collection');
  if (state.filters.industries.length) renderSideList('sideIndustryList', state.filters.industries, 'industry');
  if (state.filters.languages.length) renderSideList('sideLanguageList', state.filters.languages, 'lang');
  if (state.filters.genres.length) renderSideList('sideGenreList', state.filters.genres, 'genre');

  state.filtersLoaded = true;
  syncActiveNavUI();
}

const SLUG_SECRET = 'hdplay4u_v2_stream_shield_9x7k2m';

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function encodeWatchSlug(rawUrl) {
  if (!rawUrl) return '';
  try {
    const textBytes = new TextEncoder().encode(String(rawUrl));
    const salt = new Uint8Array(12);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(salt);
    } else {
      for (let i = 0; i < salt.length; i++) salt[i] = Math.floor(Math.random() * 256);
    }
    const lenHi = (textBytes.length >> 8) & 0xff;
    const lenLo = textBytes.length & 0xff;
    const minTotal = Math.max(210, 2 + textBytes.length + 140);
    const body = new Uint8Array(minTotal);
    body[0] = lenHi;
    body[1] = lenLo;
    body.set(textBytes, 2);
    for (let i = 2 + textBytes.length; i < minTotal; i++) {
      body[i] = Math.floor(Math.random() * 256);
    }
    const keyBytes = new TextEncoder().encode(SLUG_SECRET);
    const enc = new Uint8Array(12 + body.length);
    enc.set(salt, 0);
    for (let i = 0; i < body.length; i++) {
      const k = keyBytes[i % keyBytes.length] ^ salt[i % salt.length] ^ ((i * 31) & 0xff);
      enc[12 + i] = body[i] ^ k;
    }
    return toBase64Url(enc);
  } catch {
    return rawUrl;
  }
}

function decodeWatchSlug(token) {
  if (!token) return '';
  if (/^https?:\/\//i.test(token)) return token;
  try {
    const enc = fromBase64Url(token);
    if (enc.length < 15) return '';
    const salt = enc.slice(0, 12);
    const keyBytes = new TextEncoder().encode(SLUG_SECRET);
    const body = new Uint8Array(enc.length - 12);
    for (let i = 0; i < body.length; i++) {
      const k = keyBytes[i % keyBytes.length] ^ salt[i % salt.length] ^ ((i * 31) & 0xff);
      body[i] = enc[12 + i] ^ k;
    }
    const len = (body[0] << 8) | body[1];
    if (len <= 0 || 2 + len > body.length) return '';
    return new TextDecoder().decode(body.slice(2, 2 + len));
  } catch {
    return '';
  }
}

function buildShortWatchUrl(rawUrl) {
  if (!rawUrl) return window.location.href;
  try {
    const u = new URL(rawUrl);
    const seg = u.pathname.split('/').filter(Boolean).pop() || '';
    const idPart = seg.includes('-') ? seg.split('-').pop() : seg;
    const ep = u.searchParams.get('ep');
    const shortToken = ep ? `${idPart}~${ep}` : idPart;
    if (shortToken && /^[A-Za-z0-9_~-]+$/.test(shortToken)) {
      return `${window.location.origin}/?s=${encodeURIComponent(shortToken)}`;
    }
  } catch { }
  return `${window.location.origin}/?v=${encodeURIComponent(encodeWatchSlug(rawUrl))}`;
}

function decodeShortSlug(token) {
  if (!token) return '';
  const clean = String(token).trim();
  if (!/^[A-Za-z0-9_~-]+$/.test(clean)) return '';
  const [idPart, ep] = clean.split('~');
  if (!idPart) return '';
  return `https://movieboxhd.net/detail/v-${idPart}${ep ? `?ep=${encodeURIComponent(ep)}` : ''}`;
}

function updateWatchMetaTags(title, description, imageUrl, shareUrl) {
  const setMeta = (selector, attr, val) => {
    const el = document.querySelector(selector);
    if (el && val) el.setAttribute(attr, val);
  };
  const desc = (description || 'Watch HD movies and TV series on HDPlay4u.').slice(0, 200);
  setMeta('meta[name="description"]', 'content', desc);
  setMeta('meta[property="og:title"]', 'content', `${title} — HDPlay4u`);
  setMeta('meta[property="og:description"]', 'content', desc);
  setMeta('meta[property="og:url"]', 'content', shareUrl);
  setMeta('meta[name="twitter:title"]', 'content', `${title} — HDPlay4u`);
  setMeta('meta[name="twitter:description"]', 'content', desc);
  if (imageUrl) {
    setMeta('meta[property="og:image"]', 'content', imageUrl);
    setMeta('meta[name="twitter:image"]', 'content', imageUrl);
  }
  const canon = document.querySelector('link[rel="canonical"]');
  if (canon && shareUrl) canon.setAttribute('href', shareUrl);
}

/* Routing */
function pushStateUrl() {
  const url = new URL(window.location.href);
  url.search = '';
  if (state.mode === 'watch' && state.watchUrl) {
    url.searchParams.set('v', encodeWatchSlug(state.watchUrl));
  } else {
    if (state.view && state.view !== 'home') url.searchParams.set('view', state.view);
    if (state.query) url.searchParams.set('q', state.query);
    if (state.industry) url.searchParams.set('industry', state.industry);
    if (state.lang) url.searchParams.set('lang', state.lang);
    if (state.genre) url.searchParams.set('genre', state.genre);
    if (state.collectionId) url.searchParams.set('collection', state.collectionId);
    if (state.page > 1) url.searchParams.set('page', String(state.page));
    state.lastBrowseSearch = url.search;
  }
  history.pushState(null, '', url.toString());
}

function readStateFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const shortTok = params.get('s');
  const rawToken = params.get('v') || params.get('watch');
  const watch = shortTok ? decodeShortSlug(shortTok) : (rawToken ? decodeWatchSlug(rawToken) : '');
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
  state.collectionId = params.get('collection') || '';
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
    state.collectionId = '';
  } else if (viewName === 'collections') {
    state.industry = '';
    state.lang = '';
    state.genre = '';
    state.collectionId = '';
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
  const bottomNav = document.getElementById('mobileBottomNav');
  if (bottomNav) bottomNav.classList.remove('is-hidden');
  pushStateUrl();
  renderCurrentRoute();
}

function applyFacetFilter(kind, slug) {
  state.mode = 'browse';
  state.watchUrl = '';
  state.query = '';
  const searchInput = document.getElementById('searchInput');
  if (searchInput) searchInput.value = '';
  toggleSearchClear();
  if (kind === 'collection') {
    state.view = 'collections';
    state.collectionId = state.collectionId === slug ? '' : slug;
    state.industry = '';
    state.lang = '';
    state.genre = '';
  } else if (kind === 'industry') {
    state.view = 'industries';
    state.industry = state.industry === slug ? '' : slug;
    state.lang = '';
    state.genre = '';
    state.collectionId = '';
  } else if (kind === 'lang') {
    state.view = 'languages';
    state.lang = state.lang === slug ? '' : slug;
    state.industry = '';
    state.genre = '';
    state.collectionId = '';
  } else if (kind === 'genre') {
    state.view = 'genres';
    state.genre = state.genre === slug ? '' : slug;
    state.industry = '';
    state.lang = '';
    state.collectionId = '';
  }
  state.page = 1;
  closeMobileSidebar();
  const bottomNav = document.getElementById('mobileBottomNav');
  if (bottomNav) bottomNav.classList.remove('is-hidden');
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
const WATCH_PROGRESS_KEY = 'hdplay4u_watch_progress_v1';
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

function getCanonicalMediaKey(rawUrl) {
  if (!rawUrl) return '';
  const base = String(rawUrl).split('?')[0].replace(/\/+$/, '');
  const m = base.match(/\/detail\/(?:[^/]+-)?([A-Za-z0-9]+)$/);
  if (m && m[1]) return `mb:${m[1]}`;
  return base;
}

function getAllWatchProgress() {
  try {
    const raw = localStorage.getItem(WATCH_PROGRESS_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

function getWatchProgress(baseUrl) {
  if (!baseUrl) return null;
  const key = getCanonicalMediaKey(baseUrl);
  const all = getAllWatchProgress();
  return all[key] || all[String(baseUrl).split('?')[0]] || null;
}

function saveWatchProgress(baseUrl, patch) {
  if (!baseUrl || !patch) return;
  try {
    const key = getCanonicalMediaKey(baseUrl);
    const all = getAllWatchProgress();
    const prev = all[key] || all[String(baseUrl).split('?')[0]] || {};
    all[key] = { ...prev, ...patch, updatedAt: Date.now() };
    const entries = Object.entries(all);
    if (entries.length > 60) {
      entries.sort((a, b) => (a[1]?.updatedAt || 0) - (b[1]?.updatedAt || 0));
      delete all[entries[0][0]];
    }
    localStorage.setItem(WATCH_PROGRESS_KEY, JSON.stringify(all));
  } catch { }
}

function deleteWatchProgress(baseUrl) {
  if (!baseUrl) return;
  try {
    const key = getCanonicalMediaKey(baseUrl);
    const all = getAllWatchProgress();
    delete all[key];
    delete all[String(baseUrl).split('?')[0]];
    localStorage.setItem(WATCH_PROGRESS_KEY, JSON.stringify(all));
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
      epLink: it.el || it.epLink || '',
      season: it.s || it.season || null,
      ep: it.e || it.ep || null,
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
    ...(it.epLink && it.epLink !== it.link ? { el: it.epLink } : {}),
    ...(it.season ? { s: it.season } : {}),
    ...(it.ep ? { e: it.ep } : {}),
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
    const baseLink = entry.link.split('?')[0];
    const canonKey = getCanonicalMediaKey(baseLink);
    const list = getContinueWatching();
    const existingIdx = list.findIndex(item => getCanonicalMediaKey(item.link) === canonKey);

    const updatedItem = {
      title: entry.title,
      link: baseLink,
      epLink: entry.epLink || entry.link,
      season: entry.season || null,
      ep: entry.ep || null,
      image: entry.image || (existingIdx >= 0 ? list[existingIdx].image : null) || null,
      type: entry.type || (baseLink.includes('/series/') ? 'series' : 'movie'),
      release_year: entry.release_year || (existingIdx >= 0 ? list[existingIdx].release_year : null) || null,
      quality: entry.quality || (existingIdx >= 0 ? list[existingIdx].quality : null) || null
    };

    if (existingIdx >= 0) {
      // Update in-place: only Season, Episode, and Timeline change without duplicating
      list[existingIdx] = updatedItem;
    } else {
      list.unshift(updatedItem);
    }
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
      <svg class="yt-history-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3a9 9 0 00-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0013 21a9 9 0 000-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z"></path></svg>
      <div class="yt-suggest-info">
        <div class="yt-suggest-title">${escapeHtml(q)}</div>
      </div>
      <button type="button" class="yt-history-remove-btn" title="Remove from search history" aria-label="Remove" onclick="removeSearchHistoryItem(${idx}, event)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"></path></svg>
      </button>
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
    const canonKey = getCanonicalMediaKey(link);
    deleteWatchProgress(link);
    const list = getContinueWatching().filter(item => getCanonicalMediaKey(item.link) !== canonKey);
    if (list.length === 0) deleteCookie(CONTINUE_KEY);
    else writeContinueCookie(list);
  } catch { }
  renderContinueWatching();
}

function clearContinueHistory() {
  deleteCookie(CONTINUE_KEY);
  try { localStorage.removeItem(WATCH_PROGRESS_KEY); } catch { }
  renderContinueWatching();
}

function openContinueItem(idx) {
  const list = getContinueWatching();
  const item = list[idx];
  if (!item) return;
  const prog = getWatchProgress(item.link);
  state.mode = 'watch';
  state.watchUrl = prog?.epLink || item.epLink || item.link;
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
          const tmdbKey = getTmdbCacheKey(item.title, item.type);
          const cachedTmdb = readTmdbLocalCache(tmdbKey);
          const thumb = (cachedTmdb && (cachedTmdb.backdrop || cachedTmdb.poster)) || item.image || FALLBACK_POSTER;
          const prog = getWatchProgress(item.link);
          const sNum = prog?.season || item.season;
          const eNum = prog?.ep || item.ep;
          const epTag = (sNum && eNum) ? `S${sNum} • E${eNum}` : '';
          const pct = (prog?.currentTime > 0 && prog?.duration > 0)
            ? Math.min(98, Math.max(4, Math.round((prog.currentTime / prog.duration) * 100)))
            : 0;
          const minsLeft = (prog?.duration > 0 && prog?.currentTime > 0 && prog.duration > prog.currentTime)
            ? `${Math.max(1, Math.round((prog.duration - prog.currentTime) / 60))}m left`
            : '';
          const meta = [epTag || (item.type === 'series' ? 'Series' : 'Movie'), minsLeft || item.release_year, item.quality].filter(Boolean).join(' • ');
          const targetPlayUrl = prog?.epLink || item.epLink || item.link;
          return `
            <div class="yt-continue-card">
              <button type="button" class="yt-continue-remove" title="Remove from history" onclick="removeContinueItem('${escapeJs(item.link)}', event)">✕</button>
              <a class="yt-card" href="?v=${encodeURIComponent(encodeWatchSlug(targetPlayUrl))}" onclick="openContinueItem(${idx}); return false;">
                <div class="yt-thumb-wrap">
                  <img data-tmdb-key="${escapeHtml(tmdbKey)}" src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" onerror="this.src='${FALLBACK_POSTER}'" />
                  <span class="yt-badge-br">${escapeHtml(epTag || item.quality || 'Resume')}</span>
                  ${pct > 0 ? `<div class="yt-cw-progress"><div class="yt-cw-progress-fill" style="width:${pct}%"></div></div>` : ''}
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
  hydrateImagesWithTmdb(list, '#continueWatchingSection', routeRequestSeq);
}

function openMobileSearch() {
  document.body.classList.add('mobile-search-open');
  const input = document.getElementById('searchInput');
  if (input) {
    setTimeout(() => {
      input.focus();
      onSearchFocus();
    }, 40);
  }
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

let activeVoiceRec = null;

window.onNativeVoiceResult = function(text) {
  const input = document.getElementById('searchInput');
  const clean = String(text || '').trim();
  if (!clean) return;
  if (input) {
    input.value = clean;
    toggleSearchClear();
  }
  submitSuggestSearch();
};

function toggleVoiceSearch() {
  if (window.HDPlay4uNative && typeof window.HDPlay4uNative.startVoiceSearch === 'function') {
    window.HDPlay4uNative.startVoiceSearch();
    return;
  }
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = document.getElementById('voiceSearchBtn');
  const input = document.getElementById('searchInput');
  if (!SpeechRec) {
    if (input) {
      input.placeholder = 'Voice search not supported in this browser';
      setTimeout(() => { input.placeholder = 'Search'; }, 2500);
    }
    return;
  }

  if (activeVoiceRec) {
    try { activeVoiceRec.stop(); } catch { }
    return;
  }

  const rec = new SpeechRec();
  rec.lang = 'en-US';
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  activeVoiceRec = rec;

  if (btn) btn.classList.add('is-listening');
  if (input) input.placeholder = 'Listening...';

  let finalTranscript = '';
  rec.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) finalTranscript += t;
      else interim += t;
    }
    const text = (finalTranscript || interim).trim();
    if (input && text) {
      input.value = text;
      toggleSearchClear();
    }
    if (finalTranscript.trim()) {
      try { rec.stop(); } catch { }
      submitSuggestSearch();
    }
  };

  const cleanup = () => {
    activeVoiceRec = null;
    if (btn) btn.classList.remove('is-listening');
    if (input) input.placeholder = 'Search';
  };

  rec.onerror = cleanup;
  rec.onend = cleanup;

  try {
    rec.start();
  } catch {
    cleanup();
  }
}

/* Route Dispatcher */
let routeRequestSeq = 0;

async function renderCurrentRoute() {
  const reqId = ++routeRequestSeq;
  const browseView = document.getElementById('browseView');
  const watchView = document.getElementById('watchView');
  const videoWrap = document.getElementById('videoFrameWrap');

  if (state.mode === 'watch' && state.watchUrl) {
    closeMobileSidebar();
    document.body.classList.remove('pip-mode');
    document.body.classList.add('watch-mode');
    browseView.style.display = 'none';
    watchView.style.display = 'block';
    syncActiveNavUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await loadWatchPage(state.watchUrl, reqId);
  } else {
    if (upNextState.observer) {
      upNextState.observer.disconnect();
      upNextState.observer = null;
    }
    const keepPip = document.body.classList.contains('pip-mode');
    document.body.classList.remove('watch-mode');
    if (!keepPip) {
      destroyArtPlayer();
      watchView.style.display = 'none';
      videoWrap.innerHTML = '';
    }
    browseView.style.display = 'block';
    document.title = 'HDPlay4u — Watch Movies & Series';
    renderContinueWatching();
    if (state.view === 'search' && state.query) {
      await loadSearch(state.query, reqId);
    } else {
      await loadCatalog(reqId);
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

function extractCatalogItems(data) {
  if (!data) return [];
  if (Array.isArray(data.results) && data.results.length) return data.results;
  if (Array.isArray(data.groups) && data.groups.length) {
    const seen = new Set();
    const out = [];
    for (const grp of data.groups) {
      for (const it of (grp.items || [])) {
        if (it?.link && !seen.has(it.link)) {
          seen.add(it.link);
          out.push(it);
        }
      }
    }
    return out;
  }
  if (Array.isArray(data.sections) && data.sections.length) {
    const seen = new Set();
    const out = [];
    for (const sec of data.sections) {
      for (const it of (sec.items || [])) {
        if (it?.link && !seen.has(it.link)) {
          seen.add(it.link);
          out.push(it);
        }
      }
    }
    return out;
  }
  if (Array.isArray(data.collections) && data.collections.length) {
    const seen = new Set();
    const out = [];
    for (const col of data.collections) {
      for (const it of (col.items || [])) {
        if (it?.link && !seen.has(it.link)) {
          seen.add(it.link);
          out.push(it);
        }
      }
    }
    return out;
  }
  return [];
}

async function loadCatalog(reqId = routeRequestSeq) {
  syncActiveNavUI();
  const container = document.getElementById('resultsContainer');
  const titleEl = document.getElementById('resultsTitle');
  const pagEl = document.getElementById('paginationBar');

  container.innerHTML = renderGridSkeleton(12);
  pagEl.innerHTML = '';

  let path = '/home';
  if (state.view === 'latest') path = '/recently-updated';
  else if (state.view === 'movies') path = '/movies';
  else if (state.view === 'series') path = '/tv';
  else if (state.view === 'animation') path = '/animation';
  else if (state.view === 'short-dramas') path = '/short-dramas';
  else if (state.view === 'ranking') path = '/ranking';
  else if (state.view === 'midnight') path = '/midnight';
  else if (state.view === 'collections') path = '/collections';
  else if (state.view === 'industries' && state.industry) path = '/movies';
  else if (state.view === 'genres' && state.genre) path = '/movies';
  else if (state.view === 'languages' && state.lang) path = '/search';

  const url = new URL(`${getApiBase()}${API_PREFIX}${path}`);
  if (path === '/collections' && state.collectionId) {
    url.searchParams.set('id', state.collectionId);
  } else if (path === '/search' && state.lang) {
    url.searchParams.set('q', state.lang);
  }
  if (path === '/movies' || path === '/tv') {
    if (state.industry) url.searchParams.set('country', state.industry);
    if (state.genre) url.searchParams.set('genre', state.genre);
    if (state.page > 1) url.searchParams.set('page', String(state.page));
  } else if (path === '/animation' || path === '/short-dramas' || path === '/ranking') {
    if (state.page > 1) url.searchParams.set('page', String(state.page));
  }

  try {
    const data = await fetchJsonSafe(url.toString());
    if (reqId !== routeRequestSeq) return;
    await ensureFiltersLoaded(path === '/home' ? data : null);
    if (reqId !== routeRequestSeq) return;
    renderTaxonomySection();

    const items = extractCatalogItems(data);
    state.items = items;

    const paginatedPaths = ['/movies', '/tv', '/animation', '/short-dramas', '/ranking'];
    const isPaginated = paginatedPaths.includes(path);
    const pag = data.pagination || (isPaginated ? {
      current_page: state.page,
      total_pages: items.length >= 20 ? state.page + 1 : state.page,
      has_prev: state.page > 1,
      has_next: items.length >= 20
    } : null);

    const viewTitles = {
      home: 'Now playing',
      latest: 'Recently Updated',
      movies: 'Movies',
      series: 'TV Series',
      industries: state.industry ? `Country: ${state.industry}` : 'Countries / Industries',
      languages: state.lang ? `Language: ${state.lang}` : 'Languages',
      genres: state.genre ? `Genre: ${state.genre}` : 'Genres',
      animation: 'Animation & Anime',
      'short-dramas': 'Short Dramas',
      ranking: 'Trending Ranking',
      midnight: 'Midnight',
      collections: 'Featured Collections'
    };

    titleEl.textContent = data.category || viewTitles[state.view] || 'Now playing';

    renderPosterGrid(items);
    renderPagination(pag);
  } catch (err) {
    titleEl.textContent = 'Error loading catalog';
    container.innerHTML = `
      <div class="state-box">
        <p style="color:#ff4e45;font-weight:600;">${escapeHtml(err.message)}</p>
      </div>
    `;
  }
}

async function loadSearch(query, reqId = routeRequestSeq) {
  syncActiveNavUI();
  renderTaxonomySection();
  const container = document.getElementById('resultsContainer');
  const titleEl = document.getElementById('resultsTitle');
  const pagEl = document.getElementById('paginationBar');

  titleEl.textContent = `Search results for "${query}"`;
  pagEl.innerHTML = '';
  container.innerHTML = renderGridSkeleton(12);

  ensureFiltersLoaded();

  const url = new URL(`${getApiBase()}${API_PREFIX}/search`);
  url.searchParams.set('q', query);

  try {
    const data = await fetchJsonSafe(url.toString());
    if (reqId !== routeRequestSeq) return;
    const items = data.results || [];
    state.items = items;
    renderPosterGrid(items);
    renderPagination(null);
  } catch (err) {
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
    const tmdbKey = getTmdbCacheKey(item.title, item.type);
    const cachedTmdb = readTmdbLocalCache(tmdbKey);
    const thumb = (cachedTmdb && (cachedTmdb.backdrop || cachedTmdb.poster)) || item.backdrop || item.image || FALLBACK_POSTER;
    const yearVal = item.release_year || (cachedTmdb && cachedTmdb.release_year) || '';
    const langs = Array.isArray(item.languages) ? item.languages.slice(0, 3).map(l => String(l).toUpperCase()).join(', ') : '';
    const brBadge = item.season_tag || item.quality || (item.type === 'series' ? 'SERIES' : 'HD');
    const metaLine = [item.type === 'series' ? 'Series' : 'Movie', yearVal, langs].filter(Boolean).join(' • ');

    const channelName = item.studio || (cachedTmdb && cachedTmdb.studio) || 'HDPlay4u';
    const studioLogo = item.studio_logo || (cachedTmdb && cachedTmdb.studio_logo) || '';
    const avatarHtml = studioLogo
      ? `<img src="${escapeHtml(studioLogo)}" alt="${escapeHtml(channelName)}" loading="lazy" />`
      : escapeHtml((channelName !== 'HDPlay4u' ? channelName : (item.title || 'H')).charAt(0).toUpperCase());

    return `
      <a class="yt-card" href="?v=${encodeURIComponent(encodeWatchSlug(item.link))}" onclick="openWatchPage(${idx}); return false;" aria-label="${escapeHtml(item.title)}">
        <div class="yt-thumb-wrap">
          <img data-tmdb-key="${escapeHtml(tmdbKey)}" src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" onerror="this.src='${FALLBACK_POSTER}'" />
          ${item.age_rating ? `<span class="yt-badge-tl">${escapeHtml(item.age_rating)}</span>` : ''}
          <span class="yt-badge-br">${escapeHtml(brBadge)}</span>
        </div>
        <div class="yt-card-info">
          <span class="yt-avatar" data-tmdb-avatar="${escapeHtml(tmdbKey)}">${avatarHtml}</span>
          <div class="yt-card-text">
            <h3 class="yt-card-title">${escapeHtml(item.title)}</h3>
            <div class="yt-card-meta" data-tmdb-studio="${escapeHtml(tmdbKey)}">${escapeHtml(channelName)}</div>
            ${metaLine ? `<div class="yt-card-meta">${escapeHtml(metaLine)}</div>` : ''}
          </div>
        </div>
      </a>
    `;
  }).join('');
  container.classList.remove('is-animated');
  void container.offsetWidth;
  container.classList.add('is-animated');
  hydrateImagesWithTmdb(items, '#resultsContainer', routeRequestSeq);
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

function resetPipPosition() {
  const watchView = document.getElementById('watchView');
  if (!watchView) return;
  watchView.style.left = '';
  watchView.style.top = '';
  watchView.style.right = '';
  watchView.style.bottom = '';
  watchView.style.transform = '';
  watchView.style.animation = '';
}

function enterInAppPip() {
  const videoWrap = document.getElementById('videoFrameWrap');
  const watchView = document.getElementById('watchView');
  const browseView = document.getElementById('browseView');
  if (!videoWrap || (!videoWrap.querySelector('iframe') && !videoWrap.querySelector('video') && !videoWrap.querySelector('.yt-artplayer-host')) || !watchView) return;

  resetPipPosition();
  watchView.classList.remove('is-expanding');
  watchView.style.transition = '';
  watchView.style.transform = '';
  watchView.style.opacity = '';

  const pipTitle = document.getElementById('pipTitle');
  if (pipTitle) pipTitle.textContent = watchPlayerState.title || 'Playing';

  document.body.classList.remove('watch-mode');
  document.body.classList.add('pip-mode');
  state.mode = 'browse';

  const url = new URL(window.location.href);
  url.search = state.lastBrowseSearch || '';
  history.pushState(null, '', url.toString());

  if (browseView) {
    browseView.style.display = 'block';
    browseView.style.opacity = '';
  }

  // Only re-fetch browse catalog if nothing is rendered yet
  if (!state.items || state.items.length === 0) {
    readStateFromUrl();
    renderCurrentRoute();
  } else {
    document.title = 'HDPlay4u — Watch Movies & Series';
    syncActiveNavUI();
    renderContinueWatching();
  }
}

function expandFromPip() {
  if (pipWasDragged) {
    pipWasDragged = false;
    return;
  }
  resetPipPosition();
  if (!state.watchUrl && watchPlayerState.embedUrl) {
    state.watchUrl = watchPlayerState.embedUrl;
  }
  document.body.classList.remove('pip-mode');
  document.body.classList.add('watch-mode');
  state.mode = 'watch';
  const browseView = document.getElementById('browseView');
  const watchView = document.getElementById('watchView');
  if (browseView) {
    browseView.style.display = 'none';
    browseView.style.opacity = '';
  }
  if (watchView) {
    watchView.style.display = 'block';
    watchView.classList.remove('is-expanding');
    void watchView.offsetWidth;
    watchView.classList.add('is-expanding');
    setTimeout(() => watchView.classList.remove('is-expanding'), 450);
  }
  pushStateUrl();
  syncActiveNavUI();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeInAppPip() {
  resetPipPosition();
  destroyArtPlayer();
  document.body.classList.remove('pip-mode');
  const watchView = document.getElementById('watchView');
  const videoWrap = document.getElementById('videoFrameWrap');
  if (watchView && state.mode !== 'watch') watchView.style.display = 'none';
  if (videoWrap) videoWrap.innerHTML = '';
}

let pipWasDragged = false;

function initPipDrag() {
  const bar = document.getElementById('pipMiniBar');
  const videoWrap = document.getElementById('videoFrameWrap');
  const watchView = document.getElementById('watchView');
  if (!bar || !watchView) return;

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;
  let curTx = 0;
  let curTy = 0;
  let rafId = 0;

  const applyTransform = () => {
    rafId = 0;
    watchView.style.transform = `translate3d(${curTx}px, ${curTy}px, 0)`;
  };

  const onPointerDown = (e) => {
    if (!document.body.classList.contains('pip-mode')) return;
    if (e.target.closest('button')) return;
    dragging = true;
    pipWasDragged = false;
    const rect = watchView.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    startLeft = rect.left;
    startTop = rect.top;
    curTx = 0;
    curTy = 0;
    watchView.style.animation = 'none';
    watchView.style.left = `${startLeft}px`;
    watchView.style.top = `${startTop}px`;
    watchView.style.right = 'auto';
    watchView.style.bottom = 'auto';
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      pipWasDragged = true;
    }
    const maxLeft = Math.max(8, window.innerWidth - watchView.offsetWidth - 8);
    const maxTop = Math.max(8, window.innerHeight - watchView.offsetHeight - 8);
    const nextLeft = Math.min(maxLeft, Math.max(8, startLeft + dx));
    const nextTop = Math.min(maxTop, Math.max(8, startTop + dy));
    curTx = nextLeft - startLeft;
    curTy = nextTop - startTop;
    if (!rafId) {
      rafId = requestAnimationFrame(applyTransform);
    }
  };

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    watchView.style.left = `${startLeft + curTx}px`;
    watchView.style.top = `${startTop + curTy}px`;
    watchView.style.transform = '';
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  [bar, videoWrap].forEach((el) => {
    if (!el) return;
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  });
}

function initWatchSwipeToPip() {
  const watchView = document.getElementById('watchView');
  const pullStrip = document.getElementById('pipPullStrip');
  if (!watchView) return;
  let sy = 0;
  let sx = 0;
  const onStart = (e) => {
    if (e.touches.length !== 1 || state.mode !== 'watch' || document.body.classList.contains('pip-mode')) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
  };
  const onEnd = (e) => {
    if (e.changedTouches.length !== 1 || state.mode !== 'watch' || document.body.classList.contains('pip-mode')) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if ((window.scrollY || 0) <= 24 && dy > 60 && Math.abs(dy) > Math.abs(dx) * 1.4) {
      enterInAppPip();
    }
  };
  [watchView, pullStrip].forEach((el) => {
    if (!el) return;
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
  });
}

function goBackFromWatch() {
  document.body.classList.remove('pip-mode');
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
  if (state.view === 'latest') path = '/recently-updated';
  else if (state.view === 'movies') path = '/movies';
  else if (state.view === 'series') path = '/tv';
  else if (state.view === 'animation') path = '/animation';
  else if (state.view === 'short-dramas') path = '/short-dramas';
  else if (state.view === 'ranking') path = '/ranking';
  else if (state.view === 'search' && state.query) path = '/search';

  const url = new URL(`${getApiBase()}${API_PREFIX}${path}`);
  if (path === '/search') url.searchParams.set('q', state.query);
  if (path === '/movies' || path === '/tv') {
    if (state.industry) url.searchParams.set('country', state.industry);
    if (state.genre) url.searchParams.set('genre', state.genre);
    if (pageNum > 1) url.searchParams.set('page', String(pageNum));
  } else if (path === '/animation' || path === '/short-dramas' || path === '/ranking') {
    if (pageNum > 1) url.searchParams.set('page', String(pageNum));
  }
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
    const tmdbKey = getTmdbCacheKey(item.title, item.type);
    const cachedTmdb = readTmdbLocalCache(tmdbKey);
    const thumb = (cachedTmdb && (cachedTmdb.backdrop || cachedTmdb.poster)) || item.backdrop || item.image || FALLBACK_POSTER;
    const meta = [item.type === 'series' ? 'Series' : 'Movie', item.release_year || cachedTmdb?.release_year].filter(Boolean).join(' • ');
    const channelName = item.studio || (cachedTmdb && cachedTmdb.studio) || 'HDPlay4u';
    return `
      <a class="yt-upnext-card" href="?v=${encodeURIComponent(encodeWatchSlug(item.link))}" onclick="openUpNextItem(${idx}); return false;">
        <div class="yt-upnext-thumb">
          <img data-tmdb-key="${escapeHtml(tmdbKey)}" src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" onerror="this.src='${FALLBACK_POSTER}'" />
          ${item.season_tag ? `<span class="yt-badge-br">${escapeHtml(item.season_tag)}</span>` : ''}
        </div>
        <div class="yt-upnext-info">
          <h4 class="yt-upnext-title">${escapeHtml(item.title)}</h4>
          <div class="yt-upnext-meta" data-tmdb-studio="${escapeHtml(tmdbKey)}">${escapeHtml(channelName)}</div>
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
  hydrateImagesWithTmdb(visibleItems, '#upNextList', routeRequestSeq);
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

let watchPlayerState = {
  title: 'HDPlay4u Stream',
  embedUrl: '',
  streams: [],
  activeStreamIdx: 0,
  downloads: [],
  seasons: [],
  activeEpLink: '',
  trailerEmbedUrl: '',
  trailerVideoUrl: '',
  showingTrailer: false,
  details: null
};

let artPlayerInstance = null;

function destroyArtPlayer() {
  if (artPlayerInstance) {
    try {
      artPlayerInstance.destroy(false);
    } catch { }
    artPlayerInstance = null;
  }
}

function parseQualityRank(label) {
  const str = String(label || '').toLowerCase();
  if (str.includes('4k') || str.includes('2160')) return 2160;
  const m = str.match(/(\d{3,4})\s*p/);
  if (m) return Number(m[1]);
  if (str.includes('fhd')) return 1080;
  if (str.includes('hd')) return 720;
  if (str.includes('sd')) return 480;
  return 9999;
}

function formatQualityBadge(rawQuality, serverName, idx) {
  const txt = `${rawQuality || ''} ${serverName || ''}`;
  const m = txt.match(/(\d{3,4}p|4K)/i);
  if (m) return m[1].toUpperCase() === '4K' ? '4K' : m[1].toLowerCase();
  return rawQuality || `Option ${idx + 1}`;
}

let pendingDownloadItems = [];

function handleDownloadItemClick(idx, e) {
  const item = pendingDownloadItems[idx];
  closeDownloadModal();
  if (item && window.HDPlay4uNative && typeof window.HDPlay4uNative.download === 'function') {
    if (e) e.preventDefault();
    window.HDPlay4uNative.download(item.link, item.fileName, item.displayTitle, item.thumbnailUrl);
  }
}

function openDownloadModal() {
  const modal = document.getElementById('downloadModal');
  const listEl = document.getElementById('downloadOptionsList');
  const titleEl = document.getElementById('downloadModalTitle');
  const subEl = document.getElementById('downloadModalSub');
  if (!modal || !listEl) return;

  const epMeta = findEpisodeMeta(watchPlayerState.activeEpLink);
  const title = watchPlayerState.title || 'Video';
  const year = watchPlayerState.details?.release_year || '';
  const thumbUrl = watchPlayerState.details?.backdrop || watchPlayerState.details?.poster || watchPlayerState.details?.tmdb_backdrop || watchPlayerState.details?.tmdb_poster || '';

  if (titleEl) {
    titleEl.textContent = epMeta
      ? `Download — ${title} (S${epMeta.season} E${epMeta.epNum})`
      : `Download — ${title}`;
  }
  if (subEl) {
    subEl.textContent = epMeta
      ? `Season ${epMeta.season} • Episode ${epMeta.epNum}${epMeta.episode?.title ? ` (${epMeta.episode.title})` : ''} • Choose quality (low to high)`
      : `${year ? `${year} • ` : ''}Choose quality (low to high) to start download`;
  }

  const rawDownloads = (watchPlayerState.downloads && watchPlayerState.downloads.length)
    ? watchPlayerState.downloads
    : (watchPlayerState.streams || []).map(s => ({
        server: s.server,
        language: s.language,
        quality: s.quality,
        file_name: s.file_name,
        link: s.download_url || s.link
      }));

  const seen = new Set();
  const sorted = rawDownloads
    .filter(d => d && d.link && !seen.has(d.link) && seen.add(d.link))
    .slice()
    .sort((a, b) => parseQualityRank(a.quality || a.server) - parseQualityRank(b.quality || b.server));

  pendingDownloadItems = [];

  if (sorted.length === 0) {
    listEl.innerHTML = `<div style="color:var(--yt-muted);font-size:0.86rem;padding:12px 0;">No download links available for this title.</div>`;
  } else {
    listEl.innerHTML = sorted.map((d, idx) => {
      const qLabel = formatQualityBadge(d.quality, d.server, idx);
      const rawName = d.file_name || d.link || '';
      const extMatch = rawName.match(/\.(mp4|mkv|webm|m3u8)(?:[?#]|$)/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';

      const sPad = epMeta ? String(epMeta.season).padStart(2, '0') : '';
      const ePad = epMeta ? String(epMeta.epNum).padStart(2, '0') : '';
      const fileName = epMeta
        ? `${title} S${sPad}E${ePad}${year ? ` (${year})` : ''} [${qLabel}].${ext}`
        : `${title}${year ? ` (${year})` : ''} [${qLabel}].${ext}`;
      const displayTitle = epMeta
        ? `${title} S${epMeta.season} E${epMeta.epNum}${year ? ` (${year})` : ''}`
        : `${title}${year ? ` (${year})` : ''}`;

      pendingDownloadItems.push({
        link: d.link,
        fileName,
        displayTitle,
        thumbnailUrl: thumbUrl
      });

      const rowTitle = epMeta
        ? `Season ${epMeta.season} • Episode ${epMeta.epNum} • ${qLabel}`
        : `${title}${year ? ` (${year})` : ''} • ${qLabel}`;
      const subParts = epMeta
        ? [epMeta.episode?.title, d.server || 'Direct MP4', d.language].filter(Boolean)
        : [d.server || 'Direct MP4', d.language, fileName].filter(Boolean);
      const sub = subParts.join(' • ');

      return `
        <a class="yt-dl-option" href="${escapeHtml(d.link)}" download="${escapeHtml(fileName)}" target="_blank" rel="noopener noreferrer" onclick="handleDownloadItemClick(${idx}, event)">
          <div class="yt-dl-option-left">
            <span class="yt-dl-qbadge">${escapeHtml(epMeta ? `S${epMeta.season} E${epMeta.epNum} • ${qLabel}` : qLabel)}</span>
            <div class="yt-dl-meta">
              <span class="yt-dl-name">${escapeHtml(rowTitle)}</span>
              <span class="yt-dl-sub">${escapeHtml(sub)}</span>
            </div>
          </div>
          <svg class="yt-dl-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20h14v-2H5v2zm7-18v10.17l3.59-3.58L17 10l-5 5-5-5 1.41-1.41L11 12.17V2h1z"></path></svg>
        </a>
      `;
    }).join('');
  }

  modal.style.display = 'flex';
}

function openShareModal() {
  const modal = document.getElementById('shareModal');
  const thumbEl = document.getElementById('sharePreviewThumb');
  const titleEl = document.getElementById('sharePreviewTitle');
  const descEl = document.getElementById('sharePreviewDesc');
  const inputEl = document.getElementById('shareShortUrlInput');
  const copyBtn = document.getElementById('shareCopyBtn');
  const actionsEl = document.getElementById('shareSocialActions');
  if (!modal) return;

  const details = watchPlayerState.details || {};
  const title = watchPlayerState.title || 'HDPlay4u';
  const desc = details.synopsis || details.tmdb_overview || 'Watch movies and TV series on HDPlay4u.';
  const thumb = details.backdrop || details.poster || details.tmdb_backdrop || details.tmdb_poster || FALLBACK_POSTER;
  const activeUrl = watchPlayerState.activeEpLink || state.watchUrl || '';
  const shortUrl = buildShortWatchUrl(activeUrl);

  if (thumbEl) {
    thumbEl.src = thumb;
    thumbEl.alt = title;
  }
  if (titleEl) titleEl.textContent = title;
  if (descEl) descEl.textContent = desc;
  if (inputEl) inputEl.value = shortUrl;
  if (copyBtn) copyBtn.textContent = 'Copy';

  const shareText = `${title} — ${desc.slice(0, 120)}`;
  if (actionsEl) {
    const waUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shortUrl}`)}`;
    const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(shortUrl)}&text=${encodeURIComponent(shareText)}`;
    const fbUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shortUrl)}`;
    const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(shortUrl)}`;

    const nativeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92c0-1.61-1.31-2.92-2.92-2.92z"/></svg>';
    const waIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.79 14.12c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.37-.14-.19-1.18-1.57-1.18-3 0-1.43.75-2.13 1.01-2.42.27-.29.58-.36.77-.36h.55c.18 0 .42-.07.65.5.24.58.82 2 .89 2.14.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.74 1.22 1.59 1.98 1.09.97 2.01 1.27 2.3 1.41.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.39-.24.65-.14.27.1 1.69.8 1.98.94.29.14.48.22.55.34.07.12.07.7-.17 1.38z"/></svg>';
    const tgIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"/></svg>';
    const fbIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z"/></svg>';
    const xIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>';

    actionsEl.innerHTML = `
      ${typeof navigator.share === 'function' ? `<button type="button" class="yt-share-social-btn primary" onclick="triggerNativeShare()">${nativeIcon}<span>Share via...</span></button>` : ''}
      <a class="yt-share-social-btn" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer">${waIcon}<span>WhatsApp</span></a>
      <a class="yt-share-social-btn" href="${escapeHtml(tgUrl)}" target="_blank" rel="noopener noreferrer">${tgIcon}<span>Telegram</span></a>
      <a class="yt-share-social-btn" href="${escapeHtml(fbUrl)}" target="_blank" rel="noopener noreferrer">${fbIcon}<span>Facebook</span></a>
      <a class="yt-share-social-btn" href="${escapeHtml(xUrl)}" target="_blank" rel="noopener noreferrer">${xIcon}<span>X</span></a>
    `;
  }

  modal.style.display = 'flex';
}

function closeShareModal() {
  const modal = document.getElementById('shareModal');
  if (modal) modal.style.display = 'none';
}

async function copyShareLink() {
  const inputEl = document.getElementById('shareShortUrlInput');
  const copyBtn = document.getElementById('shareCopyBtn');
  if (!inputEl) return;
  try {
    await navigator.clipboard.writeText(inputEl.value);
  } catch {
    inputEl.select();
    document.execCommand('copy');
  }
  if (copyBtn) {
    copyBtn.textContent = 'Copied';
    setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1800);
  }
}

async function triggerNativeShare() {
  const details = watchPlayerState.details || {};
  const title = watchPlayerState.title || 'HDPlay4u';
  const text = (details.synopsis || details.tmdb_overview || 'Watch on HDPlay4u').slice(0, 140);
  const url = document.getElementById('shareShortUrlInput')?.value || buildShortWatchUrl(watchPlayerState.activeEpLink || state.watchUrl);
  try {
    await navigator.share({ title, text, url });
    closeShareModal();
  } catch { }
}

function closeDownloadModal() {
  const modal = document.getElementById('downloadModal');
  if (modal) modal.style.display = 'none';
}

function findBestStreamIndex(streams, preferredQuality) {
  if (!Array.isArray(streams) || streams.length === 0) return 0;
  if (!preferredQuality) return 0;
  const targetNorm = String(preferredQuality).trim().toLowerCase();
  const exact = streams.findIndex(s => String(s.quality || s.server || '').trim().toLowerCase() === targetNorm);
  if (exact >= 0) return exact;
  const targetRank = parseQualityRank(preferredQuality);
  let bestIdx = 0;
  let bestDiff = Infinity;
  streams.forEach((s, i) => {
    const diff = Math.abs(parseQualityRank(s.quality || s.server) - targetRank);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  });
  return bestIdx;
}

function getPreferredSubtitle(subs) {
  if (!Array.isArray(subs) || subs.length === 0) return { idx: -1, item: null };
  const prefLang = (watchPlayerState.preferredSubLang || '').toLowerCase();
  const prefLabel = (watchPlayerState.preferredSubLabel || '').toLowerCase();
  let idx = -1;
  if (prefLang || prefLabel) {
    idx = subs.findIndex(s =>
      (prefLang && String(s.language || '').toLowerCase() === prefLang)
      || (prefLabel && String(s.label || '').toLowerCase() === prefLabel)
    );
  }
  if (idx < 0) {
    idx = subs.findIndex(s => s.language === 'en' || /english/i.test(s.label || ''));
  }
  if (idx < 0) idx = 0;
  return { idx, item: subs[idx] };
}

function syncSubtitleControlIcon(art, isActive) {
  try {
    const els = new Set();
    if (art?.controls?.subtitles) els.add(art.controls.subtitles);
    if (art?.controls?.subtitle) els.add(art.controls.subtitle);
    document.querySelectorAll('#artplayerContainer .art-control-subtitles, #artplayerContainer .art-control-subtitle').forEach(el => els.add(el));
    els.forEach(el => {
      el.classList.toggle('is-sub-active', Boolean(isActive));
    });
  } catch { }
}

function getNetworkBandwidthMbps() {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!conn) return 6.0;
  if (conn.saveData) return 0.8;
  if (typeof conn.downlink === 'number' && conn.downlink > 0) return conn.downlink;
  const eff = String(conn.effectiveType || '').toLowerCase();
  if (eff === 'slow-2g' || eff === '2g') return 0.7;
  if (eff === '3g') return 2.0;
  return 6.0;
}

async function probeStreamBandwidthMbps(url) {
  if (!url) return getNetworkBandwidthMbps();
  try {
    const start = performance.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch(url, {
      headers: { Range: 'bytes=0-65535' },
      signal: ctrl.signal
    });
    const buf = await res.arrayBuffer();
    clearTimeout(timer);
    const elapsedSec = Math.max(0.02, (performance.now() - start) / 1000);
    if (buf.byteLength > 1024) {
      return (buf.byteLength * 8) / (elapsedSec * 1000000);
    }
  } catch { }
  return getNetworkBandwidthMbps();
}

function pickAdaptiveStreamIndex(streams, measuredMbps = null) {
  if (!Array.isArray(streams) || streams.length === 0) return 0;
  const ranked = streams
    .map((s, idx) => ({ idx, rank: parseQualityRank(s.quality || s.server) }))
    .sort((a, b) => a.rank - b.rank);
  const mbps = (typeof measuredMbps === 'number' && measuredMbps > 0) ? measuredMbps : getNetworkBandwidthMbps();
  let targetMaxRank = 2160;
  if (mbps < 1.2) targetMaxRank = 360;
  else if (mbps < 2.8) targetMaxRank = 480;
  else if (mbps < 5.5) targetMaxRank = 720;
  else targetMaxRank = 2160;

  let chosen = ranked[0];
  for (const item of ranked) {
    if (item.rank <= targetMaxRank) chosen = item;
  }
  return chosen ? chosen.idx : 0;
}

function reapplyPreferredSubtitle(art, subs) {
  if (!art) return;
  if (watchPlayerState.subEnabled === false || !Array.isArray(subs) || subs.length === 0) {
    art.subtitle.show = false;
    syncSubtitleControlIcon(art, false);
    return;
  }
  const { item } = getPreferredSubtitle(subs);
  if (!item) {
    syncSubtitleControlIcon(art, false);
    return;
  }
  const u = item.vtt_url || item.link || item.url || '';
  if (!u) {
    syncSubtitleControlIcon(art, false);
    return;
  }
  const t = item.vtt_url ? 'vtt' : (u.toLowerCase().includes('.vtt') ? 'vtt' : 'srt');
  try {
    art.subtitle.switch(u, { name: item.label || item.language || 'Subtitle', type: t });
    art.subtitle.show = true;
    syncSubtitleControlIcon(art, true);
  } catch { }
}

function renderWatchMedia(streamOrUrl, frameTitle, subtitles = [], resumeAtSeconds = 0) {
  const videoWrap = document.getElementById('videoFrameWrap');
  if (!videoWrap) return;

  destroyArtPlayer();

  const isObj = streamOrUrl && typeof streamOrUrl === 'object';
  const srcUrl = isObj ? (streamOrUrl.link || streamOrUrl.direct_url || '') : (streamOrUrl || '');
  const streamType = isObj ? (streamOrUrl.type || '') : '';

  if (!srcUrl) {
    videoWrap.innerHTML = `<div class="player-placeholder">Stream not available for this title.</div>`;
    return;
  }

  const isVideoFile = streamType === 'mp4'
    || streamType === 'hls'
    || streamType === 'm3u8'
    || streamType === 'video'
    || /\.(mp4|m3u8|mkv|webm)(\?|$)/i.test(srcUrl)
    || /\/api\/streams\?proxy=1/i.test(srcUrl);

  if (isVideoFile && typeof Artplayer !== 'undefined') {
    videoWrap.innerHTML = `<div id="artplayerContainer" class="yt-artplayer-host"></div>`;
    const posterUrl = watchPlayerState.details?.backdrop || watchPlayerState.details?.poster || '';

    const allStreams = (!watchPlayerState.showingTrailer && Array.isArray(watchPlayerState.streams))
      ? watchPlayerState.streams
      : [];
    const qualityList = allStreams
      .map((s, idx) => ({
        streamIdx: idx,
        default: idx === watchPlayerState.activeStreamIdx,
        html: s.quality || s.server || `Stream ${idx + 1}`,
        url: s.link || s.direct_url || '',
        directUrl: s.direct_url || '',
        rank: parseQualityRank(s.quality || s.server)
      }))
      .filter(q => q.url)
      .sort((a, b) => a.rank - b.rank);

    const subs = !watchPlayerState.showingTrailer
      ? (Array.isArray(subtitles) && subtitles.length ? subtitles : (watchPlayerState.subtitles || []))
      : [];
    const { idx: defaultSubIdx, item: firstSub } = getPreferredSubtitle(subs);
    const subUrl = (watchPlayerState.subEnabled !== false && firstSub)
      ? (firstSub.vtt_url || firstSub.link || firstSub.url || '')
      : '';
    const subExt = firstSub?.vtt_url ? 'vtt' : (subUrl.toLowerCase().includes('.vtt') ? 'vtt' : (subUrl.toLowerCase().includes('.ass') ? 'ass' : 'srt'));

    const ccIconSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M19 4H5c-1.11 0-2 .9-2 2v12c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-8 7H9.5v-.5h-2v3h2V13H11v1c0 .55-.45 1-1 1H7c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1zm7 0h-1.5v-.5h-2v3h2V13H18v1c0 .55-.45 1-1 1h-3c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1z"/></svg>';
    const headphoneIconSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 1c-4.97 0-9 4.03-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-4v8h3c1.66 0 3-1.34 3-3v-7c0-4.97-4.03-9-9-9z"/></svg>';
    const qualityIconSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-8 12H9.5v-2h-2v2H6V9h1.5v2.5h2V9H11v6zm2-6h4c.55 0 1 .45 1 1v4c0 .55-.45 1-1 1h-4V9zm1.5 4.5h2v-3h-2v3z"/></svg>';

    const settings = [];
    const controls = [];

    if (qualityList.length > 1) {
      const isAuto = watchPlayerState.autoQuality !== false;
      const activeQ = qualityList.find(q => q.streamIdx === watchPlayerState.activeStreamIdx) || qualityList[0];
      const qualitySelector = [
        {
          html: 'Auto',
          isAuto: true,
          default: isAuto
        },
        ...qualityList.map(q => ({
          ...q,
          default: !isAuto && q.streamIdx === watchPlayerState.activeStreamIdx
        }))
      ];

      settings.push({
        html: 'Quality',
        icon: qualityIconSvg,
        tooltip: isAuto ? `Auto (${activeQ?.html || 'HD'})` : (activeQ?.html || 'Auto'),
        selector: qualitySelector,
        onSelect(item) {
          if (!artPlayerInstance) return item.html;
          const curTime = artPlayerInstance.currentTime || 0;
          if (item.isAuto) {
            watchPlayerState.autoQuality = true;
            const autoIdx = pickAdaptiveStreamIndex(allStreams);
            const targetQ = qualityList.find(q => q.streamIdx === autoIdx) || qualityList[0];
            if (targetQ && targetQ.streamIdx !== watchPlayerState.activeStreamIdx) {
              watchPlayerState.activeStreamIdx = targetQ.streamIdx;
              watchPlayerState.preferredQuality = targetQ.html;
              artPlayerInstance.switchUrl(targetQ.url).then(() => {
                if (curTime > 1) artPlayerInstance.currentTime = curTime;
                reapplyPreferredSubtitle(artPlayerInstance, subs);
              }).catch(() => {});
            }
            return `Auto (${targetQ?.html || 'HD'})`;
          }
          if (!item.url) return item.html;
          watchPlayerState.autoQuality = false;
          watchPlayerState.activeStreamIdx = item.streamIdx;
          watchPlayerState.preferredQuality = item.html;
          artPlayerInstance.switchUrl(item.url).then(() => {
            if (curTime > 1) artPlayerInstance.currentTime = curTime;
            reapplyPreferredSubtitle(artPlayerInstance, subs);
          }).catch(() => {
            if (item.directUrl && artPlayerInstance) {
              artPlayerInstance.switchUrl(item.directUrl).then(() => {
                if (curTime > 1) artPlayerInstance.currentTime = curTime;
                reapplyPreferredSubtitle(artPlayerInstance, subs);
              }).catch(() => {});
            }
          });
          return item.html;
        }
      });
    }

    if (subs.length > 0) {
      const isOff = watchPlayerState.subEnabled === false;
      const subtitleSelector = [
        { html: 'Off', default: isOff, off: true },
        ...subs.map((s, i) => {
          const u = s.vtt_url || s.link || s.url || '';
          const t = s.vtt_url ? 'vtt' : (u.toLowerCase().includes('.vtt') ? 'vtt' : 'srt');
          return {
            html: s.label || s.language || `Subtitle ${i + 1}`,
            url: u,
            lang: s.language || '',
            subType: t,
            default: !isOff && i === defaultSubIdx
          };
        })
      ];

      const syncSubtitleListCurrent = (selectedLabel) => {
        subtitleSelector.forEach(opt => {
          opt.default = opt.html === selectedLabel;
        });
        document.querySelectorAll('#artplayerContainer .art-control-subtitles .art-selector-item').forEach(el => {
          const text = (el.textContent || '').trim();
          el.classList.toggle('art-current', text === selectedLabel);
        });
      };

      const handleSubtitleSelect = (item) => {
        if (!artPlayerInstance) return 'Off';
        if (item.off) {
          watchPlayerState.subEnabled = false;
          artPlayerInstance.subtitle.show = false;
          syncSubtitleControlIcon(artPlayerInstance, false);
          syncSubtitleListCurrent('Off');
          return 'Off';
        }
        watchPlayerState.subEnabled = true;
        watchPlayerState.preferredSubLang = item.lang || '';
        watchPlayerState.preferredSubLabel = item.html || '';
        if (item.url) {
          artPlayerInstance.subtitle.switch(item.url, { name: item.html, type: item.subType || 'vtt' });
          artPlayerInstance.subtitle.show = true;
          syncSubtitleControlIcon(artPlayerInstance, true);
          syncSubtitleListCurrent(item.html);
        }
        return item.html;
      };

      settings.push({
        html: 'Subtitles',
        icon: ccIconSvg,
        tooltip: isOff ? 'Off' : (firstSub?.label || firstSub?.language || 'On'),
        selector: subtitleSelector,
        onSelect(item) {
          return handleSubtitleSelect(item);
        }
      });

      controls.push({
        name: 'subtitles',
        position: 'right',
        index: 16,
        html: ccIconSvg,
        tooltip: 'Subtitles',
        selector: subtitleSelector,
        onSelect(item) {
          handleSubtitleSelect(item);
          return ccIconSvg;
        }
      });
    }
    const extAudio = !watchPlayerState.showingTrailer
      ? (Array.isArray(streamOrUrl?.external_audio) && streamOrUrl.external_audio.length
          ? streamOrUrl.external_audio
          : (watchPlayerState.audioTracks || []))
      : [];
    if (extAudio.length > 1) {
      const prefAudio = (watchPlayerState.preferredAudioLabel || '').toLowerCase();
      let defaultAudioIdx = extAudio.findIndex(a =>
        prefAudio && String(a.label || a.language || '').toLowerCase() === prefAudio
      );
      if (defaultAudioIdx < 0) {
        defaultAudioIdx = extAudio.findIndex(a => Boolean(a.is_current));
      }
      if (defaultAudioIdx < 0) defaultAudioIdx = 0;

      const audioSelector = extAudio.map((a, i) => ({
        html: a.label || a.language || `Audio ${i + 1}`,
        streamApi: a.stream_api || '',
        url: a.link || a.url || '',
        default: i === defaultAudioIdx
      }));

      const handleAudioSelect = (item) => {
        if (!artPlayerInstance) return;
        const curTime = artPlayerInstance.currentTime || 0;
        watchPlayerState.preferredAudioLabel = item.html;
        if (item.streamApi) {
          fetchJsonSafe(item.streamApi).then(newData => {
            const newStreams = Array.isArray(newData?.streams) ? newData.streams : [];
            if (!newStreams.length) return;
            const matchedIdx = findBestStreamIndex(newStreams, watchPlayerState.preferredQuality || allStreams[watchPlayerState.activeStreamIdx]?.quality);
            const matched = newStreams[matchedIdx] || newStreams[0];
            watchPlayerState.streams = newStreams;
            watchPlayerState.activeStreamIdx = matchedIdx;
            watchPlayerState.downloads = Array.isArray(newData?.downloads) ? newData.downloads : watchPlayerState.downloads;
            watchPlayerState.audioTracks = Array.isArray(newData?.audio_tracks) && newData.audio_tracks.length
              ? newData.audio_tracks
              : (matched.external_audio?.length ? matched.external_audio : extAudio);
            watchPlayerState.subtitles = Array.isArray(matched.subtitles) && matched.subtitles.length
              ? matched.subtitles
              : (Array.isArray(newData?.subtitles) ? newData.subtitles : subs);
            renderWatchMedia(matched, frameTitle || watchPlayerState.title, watchPlayerState.subtitles, curTime);
          }).catch(() => {});
        } else if (item.url) {
          artPlayerInstance.switchUrl(item.url).then(() => {
            if (curTime > 1) artPlayerInstance.currentTime = curTime;
            reapplyPreferredSubtitle(artPlayerInstance, subs);
          }).catch(() => {});
        }
      };

      settings.push({
        html: 'Audio Track',
        icon: headphoneIconSvg,
        tooltip: audioSelector[defaultAudioIdx]?.html || 'Original Audio',
        selector: audioSelector,
        onSelect(item) {
          handleAudioSelect(item);
          return item.html;
        }
      });

      controls.push({
        name: 'audio-track',
        position: 'right',
        index: 15,
        html: headphoneIconSvg,
        tooltip: `Audio: ${audioSelector[defaultAudioIdx]?.html || 'Original Audio'}`,
        selector: audioSelector,
        onSelect(item) {
          handleAudioSelect(item);
          return headphoneIconSvg;
        }
      });
    }

    const rewind10Svg = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M11.99 5V1l-5 5 5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6h-2c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8zm-1.1 11h-.85v-3.26l-1.01.31v-.69l1.77-.63h.09V16zm4.28-1.76c0 .32-.04.6-.11.82s-.17.42-.3.57-.28.26-.46.33-.37.1-.59.1-.41-.03-.59-.1-.33-.18-.46-.33-.23-.34-.3-.57-.11-.5-.11-.82v-.74c0-.32.04-.6.11-.82s.17-.42.3-.57.28-.26.46-.33.37-.1.59-.1.41.03.59.1.33.18.46.33.23.34.3.57.11.5.11.82v.74zm-.85-.86c0-.19-.02-.35-.05-.48s-.07-.23-.13-.31-.12-.14-.2-.18-.16-.06-.26-.06-.18.02-.26.06-.14.1-.2.18-.1.18-.13.31-.05.29-.05.48v.97c0 .19.02.35.05.48s.07.23.13.31.12.14.2.18.16.06.26.06.18-.02.26-.06.14-.1.2-.18.1-.18.13-.31.05-.29.05-.48v-.97z"/></svg>';
    const forward10Svg = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M4 13c0 4.4 3.6 8 8 8s8-3.6 8-8h-2c0 3.3-2.7 6-6 6s-6-2.7-6-6 2.7-6 6-6v4l5-5-5-5v4c-4.4 0-8 3.6-8 8zm6.8 3H10v-3.3l-1 .3v-.7l1.8-.6h.1V16zm4.3-1.8c0 .3 0 .6-.1.8l-.3.6s-.3.3-.5.3-.4.1-.6.1-.4 0-.6-.1-.3-.2-.5-.3-.2-.3-.3-.6-.1-.5-.1-.8v-.7c0-.3 0-.6.1-.8l.3-.6c.1-.2.3-.3.5-.3s.4-.1.6-.1.4 0 .6.1.3.2.5.3.2.3.3.6.1.5.1.8v.7zm-.8-.8v-.5s-.1-.2-.1-.3-.1-.1-.2-.2-.2-.1-.3-.1-.2 0-.3.1l-.2.2s-.1.2-.1.3v1.4s.1.2.1.3.1.1.2.2.2.1.3.1.2 0 .3-.1l.2-.2s.1-.2.1-.3v-1z"/></svg>';

    const currentEpForNext = watchPlayerState.activeEpLink || state.watchUrl || '';
    const nextEpObj = !watchPlayerState.showingTrailer ? findNextEpisode(currentEpForNext) : null;
    if (nextEpObj && nextEpObj.link) {
      const nextIconSvg = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>';
      const autoNextIconSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/></svg>';
      controls.push({
        name: 'next-episode',
        position: 'left',
        index: 12,
        html: nextIconSvg,
        tooltip: `Next: S${nextEpObj.season} E${nextEpObj.epNum}`,
        click() {
          selectEpisode(nextEpObj.link, `${watchPlayerState.title} • S${nextEpObj.season}E${nextEpObj.epNum}`);
        }
      });
      settings.push({
        html: 'Auto Next',
        icon: autoNextIconSvg,
        tooltip: watchPlayerState.autoPlayNext !== false ? 'On' : 'Off',
        switch: watchPlayerState.autoPlayNext !== false,
        onSwitch(item) {
          watchPlayerState.autoPlayNext = !item.switch;
          return !item.switch;
        }
      });
    }

    const artConfig = {
      container: '#artplayerContainer',
      url: srcUrl,
      poster: posterUrl,
      title: frameTitle || watchPlayerState.title,
      volume: 0.9,
      isLive: false,
      muted: false,
      autoplay: true,
      pip: false,
      autoSize: false,
      autoMini: false,
      screenshot: false,
      setting: true,
      icons: {
        subtitle: ccIconSvg
      },
      loop: false,
      flip: true,
      playbackRate: true,
      aspectRatio: true,
      fullscreen: true,
      fullscreenWeb: false,
      subtitleOffset: true,
      miniProgressBar: true,
      mutex: true,
      backdrop: true,
      playsInline: true,
      autoPlayback: true,
      airplay: true,
      fastForward: true,
      lock: true,
      hotkey: true,
      theme: '#ff0000',
      lang: 'en',
      settings,
      controls,
      customType: {
        m3u8(video, url, art) {
          if (typeof Hls !== 'undefined' && Hls.isSupported()) {
            if (art.hls) art.hls.destroy();
            const hls = new Hls();
            hls.loadSource(url);
            hls.attachMedia(video);
            art.hls = hls;
            art.on('destroy', () => hls.destroy());
          } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
            video.src = url;
          }
        }
      }
    };

    if (subUrl) {
      artConfig.subtitle = {
        url: subUrl,
        type: subExt,
        encoding: 'utf-8',
        escape: true,
        style: {
          color: '#ffffff',
          fontSize: '20px',
          textShadow: '0 2px 6px rgba(0,0,0,0.85)'
        }
      };
    }

    artPlayerInstance = new Artplayer(artConfig);

    // Control-synced -10s / +10s overlay buttons (always visible with controls, auto-hide with controls)
    const playerRoot = artPlayerInstance.template?.$player || document.querySelector('#artplayerContainer .art-video-player');
    if (playerRoot) {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'yt-art-seek-btn left is-visible';
      backBtn.setAttribute('aria-label', 'Rewind 10 seconds');
      backBtn.title = 'Rewind 10s';
      backBtn.innerHTML = rewind10Svg;

      const fwdBtn = document.createElement('button');
      fwdBtn.type = 'button';
      fwdBtn.className = 'yt-art-seek-btn right is-visible';
      fwdBtn.setAttribute('aria-label', 'Forward 10 seconds');
      fwdBtn.title = 'Forward 10s';
      fwdBtn.innerHTML = forward10Svg;

      const stopAndSeek = (delta) => (e) => {
        e.stopPropagation();
        if (!artPlayerInstance) return;
        const dur = artPlayerInstance.duration || Infinity;
        artPlayerInstance.currentTime = Math.min(dur, Math.max(0, (artPlayerInstance.currentTime || 0) + delta));
      };
      backBtn.addEventListener('click', stopAndSeek(-10));
      fwdBtn.addEventListener('click', stopAndSeek(10));
      backBtn.addEventListener('dblclick', (e) => e.stopPropagation());
      fwdBtn.addEventListener('dblclick', (e) => e.stopPropagation());

      playerRoot.appendChild(backBtn);
      playerRoot.appendChild(fwdBtn);

      artPlayerInstance.on('control', (isVisible) => {
        backBtn.classList.toggle('is-visible', Boolean(isVisible));
        fwdBtn.classList.toggle('is-visible', Boolean(isVisible));
        if (isVisible) {
          playerRoot.querySelectorAll('.art-control, .art-setting-item, .art-selector-item').forEach(el => {
            if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
          });
        }
      });

      // Mobile / touch center-tap Play/Pause toggle (without breaking desktop click or double-tap fullscreen)
      let tapStartX = 0;
      let tapStartY = 0;
      let tapStartTime = 0;
      playerRoot.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length === 1) {
          tapStartX = e.touches[0].clientX;
          tapStartY = e.touches[0].clientY;
          tapStartTime = Date.now();
        }
      }, { passive: true });

      playerRoot.addEventListener('touchend', (e) => {
        if (!artPlayerInstance || !e.changedTouches || e.changedTouches.length !== 1) return;
        const target = e.target;
        if (target?.closest?.('.art-bottom, .art-setting, .art-selector-list, .yt-art-seek-btn, .art-state, .art-contextmenu')) return;
        const dx = Math.abs(e.changedTouches[0].clientX - tapStartX);
        const dy = Math.abs(e.changedTouches[0].clientY - tapStartY);
        const dt = Date.now() - tapStartTime;
        if (dx < 12 && dy < 12 && dt < 350) {
          e.preventDefault();
          artPlayerInstance.toggle();
          try { artPlayerInstance.controls.show = true; } catch { }
        }
      });
    }
    setTimeout(() => {
      syncSubtitleControlIcon(artPlayerInstance, !watchPlayerState.showingTrailer && watchPlayerState.subEnabled !== false && subs.length > 0);
    }, 60);
    const baseDetailUrl = (watchPlayerState.baseDetailUrl || state.watchUrl || '').split('?')[0];
    const currentPlayLink = watchPlayerState.activeEpLink || state.watchUrl || '';

    artPlayerInstance.on('ready', () => {
      syncSubtitleControlIcon(artPlayerInstance, !watchPlayerState.showingTrailer && watchPlayerState.subEnabled !== false && subs.length > 0);
      if (watchPlayerState.showingTrailer) return;
      if (resumeAtSeconds > 1) {
        artPlayerInstance.currentTime = resumeAtSeconds;
        reapplyPreferredSubtitle(artPlayerInstance, subs);
        return;
      }
      if (!baseDetailUrl) return;
      const saved = getWatchProgress(baseDetailUrl);
      const isSameTarget = saved && getCanonicalMediaKey(saved.epLink) === getCanonicalMediaKey(currentPlayLink)
        && ((saved.epLink || '').split('?')[1] || '') === ((currentPlayLink || '').split('?')[1] || '');
      if (isSameTarget && saved.currentTime > 5) {
        if (!saved.duration || saved.currentTime < saved.duration - 15) {
          artPlayerInstance.currentTime = saved.currentTime;
        }
      }
      reapplyPreferredSubtitle(artPlayerInstance, subs);
    });

    // Adaptive Auto Quality: only active when watchPlayerState.autoQuality === true
    let lastAutoSwitchAt = 0;
    let stallTimer = null;
    const runAutoQualityCheck = async (forceStepDown = false, useProbe = false) => {
      if (!artPlayerInstance || watchPlayerState.showingTrailer || watchPlayerState.autoQuality !== true || qualityList.length < 2) return;
      const now = Date.now();
      if (!forceStepDown && now - lastAutoSwitchAt < 12000) return;

      let targetStreamIdx;
      if (forceStepDown) {
        const curRankPos = qualityList.findIndex(q => q.streamIdx === watchPlayerState.activeStreamIdx);
        targetStreamIdx = curRankPos > 0 ? qualityList[curRankPos - 1].streamIdx : watchPlayerState.activeStreamIdx;
      } else {
        const activeUrl = qualityList.find(q => q.streamIdx === watchPlayerState.activeStreamIdx)?.url || srcUrl;
        const mbps = useProbe ? await probeStreamBandwidthMbps(activeUrl) : getNetworkBandwidthMbps();
        if (!artPlayerInstance || watchPlayerState.autoQuality !== true) return;
        targetStreamIdx = pickAdaptiveStreamIndex(allStreams, mbps);
      }

      if (targetStreamIdx === watchPlayerState.activeStreamIdx) return;
      const targetQ = qualityList.find(q => q.streamIdx === targetStreamIdx);
      if (!targetQ || !targetQ.url) return;

      lastAutoSwitchAt = Date.now();
      const curTime = artPlayerInstance.currentTime || 0;
      watchPlayerState.activeStreamIdx = targetQ.streamIdx;
      watchPlayerState.preferredQuality = targetQ.html;
      artPlayerInstance.switchUrl(targetQ.url).then(() => {
        if (curTime > 1) artPlayerInstance.currentTime = curTime;
        reapplyPreferredSubtitle(artPlayerInstance, subs);
      }).catch(() => {});
    };

    if (watchPlayerState.autoQuality === true && qualityList.length > 1 && !watchPlayerState.showingTrailer) {
      setTimeout(() => runAutoQualityCheck(false, true), 4000);
    }

    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && typeof conn.addEventListener === 'function') {
      const onConnChange = () => runAutoQualityCheck(false, true);
      conn.addEventListener('change', onConnChange);
      artPlayerInstance.on('destroy', () => conn.removeEventListener('change', onConnChange));
    }

    artPlayerInstance.on('video:waiting', () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => runAutoQualityCheck(true), 3500);
    });
    artPlayerInstance.on('video:playing', () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    });

    let lastSavedTick = 0;
    artPlayerInstance.on('video:timeupdate', () => {
      if (watchPlayerState.showingTrailer || !baseDetailUrl || !artPlayerInstance) return;
      const now = Date.now();
      if (now - lastSavedTick < 3000) return;
      const cur = Math.floor(artPlayerInstance.currentTime || 0);
      const dur = Math.floor(artPlayerInstance.duration || 0);
      if (cur > 2) {
        lastSavedTick = now;
        saveWatchProgress(baseDetailUrl, {
          epLink: currentPlayLink,
          currentTime: cur,
          duration: dur
        });
      }
    });

    artPlayerInstance.on('video:ended', () => {
      if (watchPlayerState.showingTrailer || watchPlayerState.autoPlayNext === false) return;
      const nextEp = findNextEpisode(currentPlayLink);
      if (nextEp && nextEp.link) {
        selectEpisode(nextEp.link, `${watchPlayerState.title} • S${nextEp.season}E${nextEp.epNum}`);
      }
    });

    if (isObj && streamOrUrl.direct_url && streamOrUrl.direct_url !== srcUrl) {
      let triedDirectFallback = false;
      artPlayerInstance.on('error', () => {
        if (!triedDirectFallback && artPlayerInstance) {
          triedDirectFallback = true;
          artPlayerInstance.switchUrl(streamOrUrl.direct_url).catch(() => {});
        }
      });
    }
    return;
  }

  if (isVideoFile) {
    const subsHtml = (Array.isArray(subtitles) ? subtitles : []).map((s, i) => `
      <track kind="subtitles" src="${escapeHtml(s.link || s.url || '')}" srclang="${escapeHtml(s.lang || s.language || 'en')}" label="${escapeHtml(s.label || s.language || 'Subtitle')}" ${i === 0 ? 'default' : ''} />
    `).join('');
    videoWrap.innerHTML = `
      <video
        id="hdplayVideoPlayer"
        controls
        autoplay
        playsinline
        crossorigin="anonymous"
        style="width:100%;height:100%;background:#000;object-fit:contain;"
        title="${escapeHtml(frameTitle)}">
        <source src="${escapeHtml(srcUrl)}" type="video/mp4" />
        ${subsHtml}
      </video>
    `;
    return;
  }

  videoWrap.innerHTML = `
    <iframe
      src="${escapeHtml(srcUrl)}"
      allowfullscreen
      allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
      title="${escapeHtml(frameTitle)}">
    </iframe>
  `;
}

function toggleTrailerPlayback() {
  const btn = document.getElementById('watchTrailerBtn');
  const label = document.getElementById('watchTrailerLabel');
  if (!watchPlayerState.trailerVideoUrl) return;
  watchPlayerState.showingTrailer = !watchPlayerState.showingTrailer;
  if (watchPlayerState.showingTrailer) {
    // Save current playback time before switching to trailer
    const baseDetailUrl = (watchPlayerState.baseDetailUrl || state.watchUrl || '').split('?')[0];
    if (artPlayerInstance && baseDetailUrl && artPlayerInstance.currentTime > 2) {
      saveWatchProgress(baseDetailUrl, {
        epLink: watchPlayerState.activeEpLink || state.watchUrl || '',
        currentTime: Math.floor(artPlayerInstance.currentTime),
        duration: Math.floor(artPlayerInstance.duration || 0)
      });
    }
    renderWatchMedia({ link: watchPlayerState.trailerVideoUrl, type: 'mp4' }, `${watchPlayerState.title} — Trailer`);
    if (label) label.textContent = 'Back to Play';
    if (btn) btn.classList.add('is-active');
  } else {
    const baseDetailUrl = (watchPlayerState.baseDetailUrl || state.watchUrl || '').split('?')[0];
    const saved = baseDetailUrl ? getWatchProgress(baseDetailUrl) : null;
    const targetEpLink = saved?.epLink || watchPlayerState.activeEpLink || '';
    const resumeSec = (saved && saved.epLink === targetEpLink && saved.currentTime > 2) ? saved.currentTime : 0;

    if (targetEpLink && targetEpLink !== watchPlayerState.activeEpLink) {
      selectEpisode(targetEpLink, watchPlayerState.title);
    } else {
      const activeStream = watchPlayerState.streams[watchPlayerState.activeStreamIdx] || watchPlayerState.embedUrl;
      renderWatchMedia(activeStream, watchPlayerState.title, activeStream?.subtitles || watchPlayerState.subtitles || [], resumeSec);
    }
    if (label) label.textContent = 'Trailer';
    if (btn) btn.classList.remove('is-active');
  }
}

function findEpisodeMeta(epLink) {
  const seasons = watchPlayerState.seasons || [];
  for (let sIdx = 0; sIdx < seasons.length; sIdx++) {
    const sec = seasons[sIdx];
    const eps = sec.episodes || [];
    for (let eIdx = 0; eIdx < eps.length; eIdx++) {
      if (eps[eIdx].link === epLink) {
        return {
          seasonIdx: sIdx,
          epIdx: eIdx,
          season: Number(eps[eIdx].season || sec.seasonNum || sIdx + 1),
          epNum: Number(eps[eIdx].epNum || eIdx + 1),
          episode: eps[eIdx]
        };
      }
    }
  }
  return null;
}

function findNextEpisode(currentEpLink) {
  const seasons = watchPlayerState.seasons || [];
  const meta = findEpisodeMeta(currentEpLink);
  if (!meta) return null;
  const curSeasonEps = seasons[meta.seasonIdx]?.episodes || [];
  if (meta.epIdx + 1 < curSeasonEps.length) {
    const ep = curSeasonEps[meta.epIdx + 1];
    return { link: ep.link, season: meta.season, epNum: Number(ep.epNum || meta.epIdx + 2) };
  }
  if (meta.seasonIdx + 1 < seasons.length) {
    const nextSeason = seasons[meta.seasonIdx + 1];
    const firstEp = nextSeason?.episodes?.[0];
    if (firstEp) {
      return { link: firstEp.link, season: Number(firstEp.season || nextSeason.seasonNum || meta.seasonIdx + 2), epNum: Number(firstEp.epNum || 1) };
    }
  }
  return null;
}

function selectSeason(seasonIdx) {
  watchPlayerState.activeSeasonIdx = seasonIdx;
  renderMetadataBanner(watchPlayerState.details, { title: watchPlayerState.title });
}

function onEpisodeDropdownChange(selectEl) {
  if (!selectEl || !selectEl.value) return;
  const opt = selectEl.options[selectEl.selectedIndex];
  const epTitle = opt?.dataset?.title || watchPlayerState.title;
  selectEpisode(selectEl.value, epTitle);
}

async function selectEpisode(epLink, epTitle) {
  if (!epLink) return;
  watchPlayerState.activeEpLink = epLink;
  watchPlayerState.showingTrailer = false;
  const trailerBtn = document.getElementById('watchTrailerBtn');
  const trailerLabel = document.getElementById('watchTrailerLabel');
  if (trailerLabel) trailerLabel.textContent = 'Trailer';
  if (trailerBtn) trailerBtn.classList.remove('is-active');

  const epMeta = findEpisodeMeta(epLink);
  if (epMeta) {
    watchPlayerState.activeSeasonIdx = epMeta.seasonIdx;
  }
  const baseDetailUrl = (watchPlayerState.baseDetailUrl || epLink).split('?')[0];
  const prevProg = getWatchProgress(baseDetailUrl);
  const isSameEp = prevProg && getCanonicalMediaKey(prevProg.epLink) === getCanonicalMediaKey(epLink)
    && (new URL(prevProg.epLink, 'https://x.y').searchParams.get('ep') || '') === (new URL(epLink, 'https://x.y').searchParams.get('ep') || '');
  saveWatchProgress(baseDetailUrl, {
    epLink,
    season: epMeta?.season || 1,
    ep: epMeta?.epNum || 1,
    epTitle: epTitle || epMeta?.episode?.title || '',
    currentTime: isSameEp ? (prevProg.currentTime || 0) : 0,
    duration: isSameEp ? (prevProg.duration || 0) : 0
  });
  saveContinueWatching({
    title: watchPlayerState.title,
    link: baseDetailUrl,
    epLink,
    season: epMeta?.season || 1,
    ep: epMeta?.epNum || 1,
    image: watchPlayerState.details?.backdrop || watchPlayerState.details?.poster,
    type: 'series',
    release_year: watchPlayerState.details?.release_year,
    quality: watchPlayerState.details?.quality || watchPlayerState.details?.resolution
  });

  const videoWrap = document.getElementById('videoFrameWrap');
  if (videoWrap) videoWrap.innerHTML = `<div class="yt-skeleton-player yt-shimmer"></div>`;
  renderMetadataBanner(watchPlayerState.details, { title: watchPlayerState.title });

  try {
    const streamData = await fetchJsonSafe(`${getApiBase()}${API_PREFIX}/streams?url=${encodeURIComponent(epLink)}`);
    watchPlayerState.streams = Array.isArray(streamData?.streams) ? streamData.streams : [];
    watchPlayerState.downloads = Array.isArray(streamData?.downloads) ? streamData.downloads : [];
    watchPlayerState.audioTracks = Array.isArray(streamData?.audio_tracks) ? streamData.audio_tracks : [];
    watchPlayerState.subtitles = Array.isArray(streamData?.subtitles) ? streamData.subtitles : [];
    const matchedIdx = watchPlayerState.autoQuality !== false
      ? pickAdaptiveStreamIndex(watchPlayerState.streams)
      : findBestStreamIndex(watchPlayerState.streams, watchPlayerState.preferredQuality);
    watchPlayerState.activeStreamIdx = matchedIdx;
    const dlBtn = document.getElementById('watchDownloadBtn');
    if (dlBtn) {
      dlBtn.style.display = (watchPlayerState.downloads.length > 0 || watchPlayerState.streams.length > 0) ? 'inline-flex' : 'none';
    }
    const activeStream = watchPlayerState.streams[matchedIdx] || watchPlayerState.streams[0] || streamData?.embed_url || '';
    watchPlayerState.embedUrl = typeof activeStream === 'string' ? activeStream : (activeStream?.link || '');
    renderWatchMedia(activeStream, epTitle || watchPlayerState.title, activeStream?.subtitles || []);
    renderMetadataBanner(watchPlayerState.details, { title: watchPlayerState.title });
  } catch (err) {
    if (videoWrap) {
      videoWrap.innerHTML = `<div class="player-placeholder" style="color:#ff4e45;">${escapeHtml(err.message)}</div>`;
    }
  }
}

async function loadWatchPage(targetUrl, reqId = routeRequestSeq) {
  const videoWrap = document.getElementById('videoFrameWrap');
  const titleEl = document.getElementById('watchTitle');
  const badgeEl = document.getElementById('watchTypeBadge');
  const metadataSection = document.getElementById('metadataSection');
  const trailerBtn = document.getElementById('watchTrailerBtn');
  const trailerLabel = document.getElementById('watchTrailerLabel');

  watchPlayerState = {
    title: 'HDPlay4u Stream',
    embedUrl: '',
    streams: [],
    activeStreamIdx: 0,
    downloads: [],
    seasons: [],
    activeSeasonIdx: 0,
    activeEpLink: targetUrl,
    trailerVideoUrl: '',
    showingTrailer: false,
    details: null
  };
  const dlBtn = document.getElementById('watchDownloadBtn');
  const shareBtn = document.getElementById('watchShareBtn');
  if (shareBtn) shareBtn.style.display = 'inline-flex';
  if (dlBtn) dlBtn.style.display = 'none';
  if (trailerLabel) trailerLabel.textContent = 'Trailer';
  if (trailerBtn) {
    trailerBtn.style.display = 'none';
    trailerBtn.classList.remove('is-active');
  }

  ensureFiltersLoaded();

  renderUpNext(targetUrl);
  titleEl.innerHTML = `<span class="yt-skeleton-line w-65 yt-shimmer" style="display:inline-block;height:22px;"></span>`;
  metadataSection.innerHTML = `<div class="yt-skeleton-desc yt-shimmer"></div>`;
  badgeEl.textContent = 'Loading...';
  videoWrap.innerHTML = `<div class="yt-skeleton-player yt-shimmer"></div>`;

  const baseDetailUrl = targetUrl.split('?')[0];

  try {
    const [detailsRes, streamsRes, episodesRes] = await Promise.allSettled([
      fetchJsonSafe(`${getApiBase()}${API_PREFIX}/details?url=${encodeURIComponent(baseDetailUrl)}`),
      fetchJsonSafe(`${getApiBase()}${API_PREFIX}/streams?url=${encodeURIComponent(targetUrl)}`),
      fetchJsonSafe(`${getApiBase()}${API_PREFIX}/episodes?url=${encodeURIComponent(baseDetailUrl)}`)
    ]);
    if (reqId !== routeRequestSeq) return;

    const rawDetails = detailsRes.status === 'fulfilled' ? detailsRes.value : null;
    let streamData = streamsRes.status === 'fulfilled' ? streamsRes.value : null;
    const episodesData = episodesRes.status === 'fulfilled' ? episodesRes.value : null;

    if (!rawDetails && !streamData) {
      throw new Error(streamsRes.reason?.message || detailsRes.reason?.message || 'Failed to load stream');
    }

    const seasons = Array.isArray(episodesData?.seasons) ? episodesData.seasons : [];
    const isSeries = rawDetails?.type === 'series' || seasons.length > 1 || (seasons[0]?.episodes?.length || 0) > 1;
    const hasExplicitEp = /[?&]ep=/i.test(targetUrl);

    // Intelligent Series Playback: resume last played episode or default to Season 1 Episode 1
    let resolvedPlayUrl = targetUrl;
    if (isSeries && seasons.length > 0 && !hasExplicitEp) {
      const savedProg = getWatchProgress(baseDetailUrl);
      const savedExists = savedProg?.epLink && seasons.some(s => (s.episodes || []).some(e => e.link === savedProg.epLink));
      if (savedExists) {
        resolvedPlayUrl = savedProg.epLink;
      } else if (seasons[0]?.episodes?.[0]?.link) {
        resolvedPlayUrl = seasons[0].episodes[0].link;
      }
      if (resolvedPlayUrl !== targetUrl) {
        try {
          streamData = await fetchJsonSafe(`${getApiBase()}${API_PREFIX}/streams?url=${encodeURIComponent(resolvedPlayUrl)}`);
        } catch { }
      }
    }
    if (reqId !== routeRequestSeq) return;

    const streams = Array.isArray(streamData?.streams) ? streamData.streams : [];
    const downloads = Array.isArray(streamData?.downloads) ? streamData.downloads : [];
    const initialStreamIdx = pickAdaptiveStreamIndex(streams);
    const activeStream = streams[initialStreamIdx] || streams[0] || streamData?.embed_url || '';
    const embedUrl = typeof activeStream === 'string' ? activeStream : (activeStream?.link || '');

    const title = rawDetails?.title || streamData?.title || 'HDPlay4u Stream';
    const tmdbDetails = await tmdbFetchFullDetails(title, isSeries ? 'tv' : 'movie', rawDetails?.tmdb_id || null);
    if (reqId !== routeRequestSeq) return;

    const details = {
      ...(rawDetails || {}),
      ...(tmdbDetails ? {
        poster: tmdbDetails.poster || rawDetails?.poster || rawDetails?.tmdb_poster,
        backdrop: tmdbDetails.backdrop || rawDetails?.backdrop || rawDetails?.tmdb_backdrop,
        tagline: tmdbDetails.tagline || rawDetails?.tagline,
        synopsis: tmdbDetails.synopsis || rawDetails?.synopsis || rawDetails?.tmdb_overview,
        release_year: tmdbDetails.release_year || rawDetails?.release_year,
        rating: tmdbDetails.rating || rawDetails?.tmdb_rating || rawDetails?.rating,
        user_score_percent: tmdbDetails.user_score_percent,
        vote_count: tmdbDetails.vote_count,
        duration: tmdbDetails.duration || rawDetails?.duration,
        genres: (tmdbDetails.genres && tmdbDetails.genres.length) ? tmdbDetails.genres : rawDetails?.genres,
        directors: tmdbDetails.directors || [],
        cast: (tmdbDetails.cast && tmdbDetails.cast.length) ? tmdbDetails.cast : rawDetails?.cast,
        keywords: tmdbDetails.keywords || [],
        studio: tmdbDetails.studio || rawDetails?.studio || null,
        studio_logo: tmdbDetails.studio_logo || null
      } : {})
    };

    const channelEl = document.getElementById('watchChannelName');
    const channelAv = document.getElementById('watchChannelAvatar');
    const resolvedStudio = details?.studio || 'HDPlay4u';
    if (channelEl) channelEl.textContent = resolvedStudio;
    if (channelAv) {
      if (details?.studio_logo) {
        channelAv.innerHTML = `<img src="${escapeHtml(details.studio_logo)}" alt="${escapeHtml(resolvedStudio)}" />`;
      } else {
        channelAv.textContent = resolvedStudio !== 'HDPlay4u' ? resolvedStudio.slice(0, 2).toUpperCase() : 'HD';
      }
    }

    const trailerVideoUrl = rawDetails?.trailer_url || rawDetails?.tmdb_trailer_url || '';

    let initialSeasonIdx = 0;
    let activeSeasonNum = null;
    let activeEpNum = null;
    for (let sIdx = 0; sIdx < seasons.length; sIdx++) {
      const sec = seasons[sIdx];
      const epList = sec.episodes || [];
      const foundEp = epList.find(e => e.link === resolvedPlayUrl);
      if (foundEp) {
        initialSeasonIdx = sIdx;
        activeSeasonNum = Number(foundEp.season || sec.seasonNum || sIdx + 1);
        activeEpNum = Number(foundEp.epNum || 1);
        break;
      }
    }

    watchPlayerState = {
      title,
      baseDetailUrl,
      embedUrl: embedUrl || '',
      streams,
      activeStreamIdx: initialStreamIdx,
      autoQuality: true,
      downloads,
      audioTracks: Array.isArray(streamData?.audio_tracks) ? streamData.audio_tracks : [],
      subtitles: Array.isArray(streamData?.subtitles) ? streamData.subtitles : [],
      seasons,
      activeSeasonIdx: initialSeasonIdx,
      activeEpLink: resolvedPlayUrl,
      trailerVideoUrl,
      showingTrailer: false,
      preferredQuality: activeStream?.quality || '',
      preferredAudioLabel: '',
      preferredSubLang: '',
      preferredSubLabel: '',
      subEnabled: true,
      details
    };

    if (Array.isArray(details?.related) && details.related.length > 0) {
      upNextState.items = details.related.filter(it => it?.link && it.link !== targetUrl);
      upNextState.visibleCount = 12;
      renderUpNextList();
    }

    document.title = `${title} — HDPlay4u`;
    updateWatchMetaTags(
      title,
      details?.synopsis || details?.tmdb_overview,
      details?.backdrop || details?.poster || details?.tmdb_backdrop || details?.tmdb_poster,
      buildShortWatchUrl(resolvedPlayUrl)
    );
    titleEl.textContent = title;
    const mediaLabel = isSeries ? 'Series' : 'Movie';
    const directors = Array.isArray(details?.directors) ? details.directors.filter(Boolean) : [];
    const subParts = [mediaLabel, directors.length ? directors.join(', ') : (details?.quality || details?.resolution), details?.country].filter(Boolean);
    badgeEl.textContent = subParts.join(' • ');

    if (trailerBtn) {
      trailerBtn.style.display = trailerVideoUrl ? 'inline-flex' : 'none';
    }
    if (dlBtn) {
      dlBtn.style.display = (downloads.length > 0 || streams.length > 0) ? 'inline-flex' : 'none';
    }

    renderWatchMedia(activeStream, title, activeStream?.subtitles || []);

    if (isSeries && activeSeasonNum && activeEpNum) {
      saveWatchProgress(baseDetailUrl, {
        epLink: resolvedPlayUrl,
        season: activeSeasonNum,
        ep: activeEpNum
      });
    }

    saveContinueWatching({
      title,
      link: baseDetailUrl,
      epLink: resolvedPlayUrl,
      season: activeSeasonNum,
      ep: activeEpNum,
      image: details?.backdrop || details?.poster || details?.tmdb_backdrop || details?.tmdb_poster,
      type: isSeries ? 'series' : 'movie',
      release_year: details?.release_year,
      quality: details?.quality || details?.resolution
    });

    renderMetadataBanner(details, {
      title,
      image: details?.poster || details?.backdrop
    });
  } catch (err) {
    videoWrap.innerHTML = `<div class="player-placeholder" style="color:#ff4e45;">${escapeHtml(err.message)}</div>`;
  }
}

function toggleWatchDesc(forceToggle = false) {
  const box = document.getElementById('ytDescBox');
  const btn = document.getElementById('ytMoreBtn');
  if (!box || !btn) return;
  if (!forceToggle && !box.classList.contains('is-collapsed')) return;
  const collapsed = box.classList.toggle('is-collapsed');
  btn.textContent = collapsed ? '...more' : 'Show less';
}

function renderMetadataBanner(meta, fallbackItem) {
  const metadataSection = document.getElementById('metadataSection');
  const title = meta?.title || fallbackItem?.title || 'Untitled';
  const poster = meta?.poster || meta?.tmdb_poster || meta?.moviebox_poster || fallbackItem?.image || FALLBACK_POSTER;
  const tagline = meta?.tagline || '';
  const synopsis = meta?.synopsis || meta?.tmdb_overview || fallbackItem?.overview || '';
  const year = meta?.release_year || fallbackItem?.release_year;
  const rating = (meta?.tmdb_rating && Number(meta.tmdb_rating) > 0) ? meta.tmdb_rating : (meta?.rating && Number(meta.rating) > 0 ? meta.rating : null);
  const duration = meta?.duration || (meta?.runtime_minutes ? `${meta.runtime_minutes} min` : null);
  const quality = meta?.quality || meta?.resolution;
  const genres = Array.isArray(meta?.genres) ? meta.genres : [];
  const langs = Array.isArray(meta?.languages) ? meta.languages : [];
  const directors = Array.isArray(meta?.directors) ? meta.directors : [];
  const cast = Array.isArray(meta?.cast) ? meta.cast : [];
  const keywords = Array.isArray(meta?.keywords) ? meta.keywords : [];
  const userScore = meta?.user_score_percent;
  const voteCount = meta?.vote_count;
  const scoreText = rating
    ? `Score ${rating}${userScore ? ` (${userScore}% User Score` : ''}${voteCount ? ` • ${voteCount} votes` : ''}${userScore ? ')' : ''}`
    : '';

  const seasons = watchPlayerState.seasons || [];
  const hasSeriesEpisodes = seasons.some(s => (s.episodes || []).length > 1 || seasons.length > 1);
  const activeSeasonIdx = Math.min(Math.max(0, watchPlayerState.activeSeasonIdx || 0), Math.max(0, seasons.length - 1));
  const activeSeason = seasons[activeSeasonIdx];

  const episodesHtml = hasSeriesEpisodes && activeSeason ? `
    <div class="yt-episodes-panel" onclick="event.stopPropagation()">
      <div class="yt-ep-dropdown-row">
        <select class="yt-ep-select" aria-label="Select Season" onchange="selectSeason(Number(this.value))">
          ${seasons.map((sec, sIdx) => `
            <option value="${sIdx}" ${sIdx === activeSeasonIdx ? 'selected' : ''}>
              ${escapeHtml(sec.name || `Season ${sec.seasonNum || sIdx + 1}`)}
            </option>
          `).join('')}
        </select>
      </div>
      <div class="yt-episodes-rail">
        ${(activeSeason.episodes || []).map(ep => `
          <button type="button" class="yt-ep-btn ${watchPlayerState.activeEpLink === ep.link ? 'is-active' : ''}" onclick="selectEpisode('${escapeJs(ep.link)}', '${escapeJs(`${title} • S${ep.season || activeSeason.seasonNum || 1}E${ep.epNum || 1}`)}')">
            <span class="yt-ep-num">E${escapeHtml(ep.epNum || ep.id || '')}</span>
            <span class="yt-ep-title">${escapeHtml(ep.title || `Episode ${ep.epNum || ''}`)}</span>
            ${ep.runtime ? `<span class="yt-ep-time">${escapeHtml(ep.runtime)}</span>` : ''}
          </button>
        `).join('')}
      </div>
    </div>
  ` : '';

  const castHtml = cast.length > 0 ? `
    <div class="yt-desc-extra" onclick="event.stopPropagation()">
      <div class="yt-meta-line"><span class="yt-meta-label">Top Billed Cast:</span></div>
      <div class="yt-cast-row">
        ${cast.map(c => {
          const name = typeof c === 'string' ? c : (c.name || '');
          const charName = typeof c === 'object' ? (c.character || c.role || '') : '';
          const photo = typeof c === 'object' ? (c.profile_url || c.image || FALLBACK_POSTER) : FALLBACK_POSTER;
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
    ${episodesHtml}
    <div class="yt-desc-box is-collapsed" id="ytDescBox" onclick="toggleWatchDesc()">
      <div class="yt-desc-body">
        <img class="meta-poster" src="${escapeHtml(poster)}" alt="${escapeHtml(title)}" onerror="this.src='${FALLBACK_POSTER}'" />
        <div style="flex:1;min-width:0;">
          <div class="meta-badges">
            ${year ? `<span class="meta-badge accent">${escapeHtml(year)}</span>` : ''}
            ${quality ? `<span class="meta-badge accent">${escapeHtml(quality)}</span>` : ''}
            ${scoreText ? `<span class="meta-badge">${escapeHtml(scoreText)}</span>` : ''}
            ${duration ? `<span class="meta-badge">${escapeHtml(duration)}</span>` : ''}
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
      <button type="button" class="yt-more-btn" id="ytMoreBtn" onclick="event.stopPropagation(); toggleWatchDesc(true)">...more</button>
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
    closeDownloadModal();
    closeShareModal();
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

  const btn = document.getElementById('themeToggleBtn');
  if (btn) {
    btn.classList.add('is-animating');
    setTimeout(() => btn.classList.remove('is-animating'), 420);
  }

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    applyTheme(next);
    return;
  }

  const rect = btn ? btn.getBoundingClientRect() : null;
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 40;
  const y = rect ? rect.top + rect.height / 2 : 28;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  if (typeof document.startViewTransition === 'function') {
    const transition = document.startViewTransition(() => {
      applyTheme(next);
    });
    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 500,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    }).catch(() => {});
    return;
  }

  // Fallback full-page circular reveal for browsers without View Transitions API
  const ripple = document.createElement('div');
  ripple.className = 'theme-switch-ripple';
  ripple.style.background = next === 'dark' ? '#0f0f0f' : '#ffffff';
  ripple.style.clipPath = `circle(0px at ${x}px ${y}px)`;
  document.body.appendChild(ripple);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      ripple.style.clipPath = `circle(${endRadius}px at ${x}px ${y}px)`;
    });
  });

  setTimeout(() => {
    applyTheme(next);
    ripple.style.opacity = '0';
    setTimeout(() => ripple.remove(), 240);
  }, 360);
}

let deferredPwaPrompt = null;

function initPwa() {
  const btn = document.getElementById('pwaInstallBtn');
  const installedBadge = document.getElementById('pwaInstalledBadge');
  const androidLink = document.getElementById('androidTvAppLink');
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isSmartTv = /TV|SMART-TV|SmartTV|Tizen|Web0S|WebOS|BRAVIA|AFT|CrKey|GoogleTV|Android TV/i.test(ua);
  const isAndroidWebView = /; wv\)/i.test(ua);
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isDesktopOrIos = (!isAndroid && !isSmartTv) || isIos;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  if (isStandalone) {
    if (btn) btn.style.display = 'none';
    if (installedBadge) installedBadge.style.display = 'flex';
  } else if (isDesktopOrIos) {
    if (btn) btn.style.display = 'flex';
  } else {
    if (btn) btn.style.display = 'none';
    if (!isAndroidWebView && androidLink) {
      androidLink.style.display = 'flex';
    }
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    if (!isDesktopOrIos || isStandalone) return;
    deferredPwaPrompt = e;
    if (btn) btn.style.display = 'flex';
  });

  window.addEventListener('appinstalled', () => {
    deferredPwaPrompt = null;
    if (btn) btn.style.display = 'none';
    if (installedBadge) installedBadge.style.display = 'flex';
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

function getFocusableElements() {
  const openModal = ['downloadModal', 'shareModal', 'appPromoModal']
    .map(id => document.getElementById(id))
    .find(m => m && m.style.display !== 'none');

  const root = openModal || document;
  const selector = [
    'a[href]',
    'button:not(:disabled)',
    'select:not(:disabled)',
    'input:not([type="hidden"]):not(:disabled)',
    '[tabindex="0"]'
  ].join(',');

  return Array.from(root.querySelectorAll(selector)).filter((el) => {
    if (el.hidden) return false;
    if (el.classList.contains('yt-art-seek-btn') && !el.classList.contains('is-visible')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

function moveSpatialFocus(direction) {
  const candidates = getFocusableElements();
  if (candidates.length === 0) return;

  const active = document.activeElement;
  if (!active || active === document.body || !candidates.includes(active)) {
    const preferred = document.querySelector('#watchView .yt-trailer-btn:not([style*="display: none"]), #watchView .back-btn, #resultsContainer .yt-card, .filter-chip')
      || candidates[0];
    if (preferred) {
      preferred.focus({ preventScroll: false });
      preferred.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
    return;
  }

  const cur = active.getBoundingClientRect();
  const cx = cur.left + cur.width / 2;
  const cy = cur.top + cur.height / 2;

  let best = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let valid = false;
    let primary = 0;
    let secondary = 0;

    if (direction === 'ArrowRight' && dx > 8) {
      valid = true;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowLeft' && dx < -8) {
      valid = true;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowDown' && dy > 8) {
      valid = true;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (direction === 'ArrowUp' && dy < -8) {
      valid = true;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    if (!valid) continue;
    // Favor elements aligned along the movement axis
    const score = primary + secondary * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (best) {
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }
}

function togglePlayerFullscreen() {
  if (artPlayerInstance) {
    artPlayerInstance.fullscreen = !artPlayerInstance.fullscreen;
    return;
  }
  const wrap = document.getElementById('videoFrameWrap');
  if (!wrap) return;
  if (document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
  } else {
    wrap.requestFullscreen?.().catch(() => {});
  }
}

function handleTvRemoteBack() {
  const dlModal = document.getElementById('downloadModal');
  if (dlModal && dlModal.style.display !== 'none') {
    closeDownloadModal();
    return true;
  }
  const shModal = document.getElementById('shareModal');
  if (shModal && shModal.style.display !== 'none') {
    closeShareModal();
    return true;
  }
  const promoModal = document.getElementById('appPromoModal');
  if (promoModal && promoModal.style.display !== 'none') {
    dismissAppPromo();
    return true;
  }
  const dd = document.getElementById('searchDropdown');
  if (dd && dd.classList.contains('open')) {
    closeSearchDropdown();
    return true;
  }
  if (document.body.classList.contains('mobile-search-open')) {
    closeMobileSearch();
    return true;
  }
  if (document.body.classList.contains('sidebar-mobile-open')) {
    closeMobileSidebar();
    return true;
  }
  if (document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
    return true;
  }
  if (state.mode === 'watch') {
    goBackFromWatch();
    return true;
  }
  if (state.view !== 'home' || state.industry || state.lang || state.genre || state.page > 1 || state.query) {
    navigateToView('home');
    return true;
  }
  return false;
}

function initTvRemoteNavigation() {
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable;

    // Tizen (10009), webOS (461), Android TV BrowserBack, Escape, Backspace (outside inputs)
    if (
      e.key === 'Escape' ||
      e.key === 'BrowserBack' ||
      e.key === 'GoBack' ||
      e.keyCode === 10009 ||
      e.keyCode === 461 ||
      (e.key === 'Backspace' && !isTyping)
    ) {
      if (handleTvRemoteBack()) {
        e.preventDefault();
      }
      return;
    }

    if (isTyping) {
      if (e.key === 'ArrowDown') {
        const firstSuggest = document.querySelector('#searchDropdown.open .yt-suggest-item');
        if (firstSuggest) {
          e.preventDefault();
          firstSuggest.focus();
        }
      }
      return;
    }

    // TV Remote Media Keys
    if (e.key === 'MediaPlayPause' && artPlayerInstance) {
      e.preventDefault();
      artPlayerInstance.toggle();
      return;
    }
    if (e.key === 'MediaPlay' && artPlayerInstance) {
      e.preventDefault();
      artPlayerInstance.play();
      return;
    }
    if (e.key === 'MediaPause' && artPlayerInstance) {
      e.preventDefault();
      artPlayerInstance.pause();
      return;
    }
    if (e.key === 'MediaRewind' && artPlayerInstance) {
      e.preventDefault();
      artPlayerInstance.currentTime = Math.max(0, (artPlayerInstance.currentTime || 0) - 10);
      return;
    }
    if (e.key === 'MediaFastForward' && artPlayerInstance) {
      e.preventDefault();
      const dur = artPlayerInstance.duration || Infinity;
      artPlayerInstance.currentTime = Math.min(dur, (artPlayerInstance.currentTime || 0) + 10);
      return;
    }
    if (e.key === 'MediaTrackNext' && state.mode === 'watch' && !watchPlayerState.showingTrailer) {
      const nextEp = findNextEpisode(watchPlayerState.activeEpLink || state.watchUrl || '');
      if (nextEp && nextEp.link) {
        e.preventDefault();
        selectEpisode(nextEp.link, `${watchPlayerState.title} • S${nextEp.season}E${nextEp.epNum}`);
      }
      return;
    }

    const dirMap = {
      ArrowUp: 'ArrowUp',
      ArrowDown: 'ArrowDown',
      ArrowLeft: 'ArrowLeft',
      ArrowRight: 'ArrowRight',
      DPAD_UP: 'ArrowUp',
      DPAD_DOWN: 'ArrowDown',
      DPAD_LEFT: 'ArrowLeft',
      DPAD_RIGHT: 'ArrowRight'
    };
    const mappedDir = dirMap[e.key];
    if (mappedDir) {
      e.preventDefault();
      if (artPlayerInstance && state.mode === 'watch') {
        try { artPlayerInstance.controls.show = true; } catch { }
      }
      moveSpatialFocus(mappedDir);
      return;
    }

    if ((e.key === 'f' || e.key === 'F') && state.mode === 'watch') {
      e.preventDefault();
      togglePlayerFullscreen();
      return;
    }

    if (e.key === 'Enter' || e.key === 'Select' || e.key === ' ') {
      const active = document.activeElement;
      if (active?.id === 'videoFrameWrap') {
        e.preventDefault();
        if (artPlayerInstance) {
          artPlayerInstance.toggle();
          try { artPlayerInstance.controls.show = true; } catch { }
        } else {
          togglePlayerFullscreen();
        }
        return;
      }
      if (active && active.closest('#artplayerContainer') && active.tagName === 'DIV') {
        e.preventDefault();
        active.click();
      }
    }
  });
}

function initMobileBottomNavBehavior() {
  const nav = document.getElementById('mobileBottomNav');
  if (!nav) return;

  let lastY = window.scrollY || 0;
  let scrollTicking = false;
  window.addEventListener('scroll', () => {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(() => {
      scrollTicking = false;
      if (window.innerWidth > 720 || state.mode !== 'browse') {
        nav.classList.remove('is-hidden');
        return;
      }
      const curY = window.scrollY || 0;
      const diff = curY - lastY;
      if (curY <= 40) {
        nav.classList.remove('is-hidden');
      } else if (diff > 10 && curY > 80) {
        nav.classList.add('is-hidden');
      } else if (diff < -10) {
        nav.classList.remove('is-hidden');
      }
      lastY = curY;
    });
  }, { passive: true });

  const browseView = document.getElementById('browseView');
  if (!browseView) return;

  const SWIPE_VIEWS = ['home', 'latest', 'movies', 'series', 'animation'];
  let startX = 0;
  let startY = 0;
  let ignoreSwipe = false;

  browseView.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || window.innerWidth > 720 || state.mode !== 'browse') {
      ignoreSwipe = true;
      return;
    }
    const target = e.target;
    ignoreSwipe = Boolean(
      target?.closest?.('.filter-chips-bar, .yt-continue-row, .yt-cast-row, input, textarea')
      || document.body.classList.contains('sidebar-mobile-open')
      || document.body.classList.contains('mobile-search-open')
    );
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  browseView.addEventListener('touchend', (e) => {
    if (ignoreSwipe || e.changedTouches.length !== 1 || state.mode !== 'browse') return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return;

    const currentIdx = SWIPE_VIEWS.indexOf(state.view);
    if (currentIdx === -1) return;
    const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
    if (nextIdx >= 0 && nextIdx < SWIPE_VIEWS.length) {
      navigateToView(SWIPE_VIEWS[nextIdx]);
    }
  }, { passive: true });
}

const APP_PROMO_KEY = 'hdplay4u_app_promo_dismissed_at';
const APP_PROMO_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;

function initAppPromoPopup() {
  const modal = document.getElementById('appPromoModal');
  if (!modal) return;
  const ua = navigator.userAgent || '';
  const isNativeWebView = /; wv\)/i.test(ua) || Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isNativeWebView || isStandalone) return;

  try {
    const lastDismissed = Number(localStorage.getItem(APP_PROMO_KEY) || '0');
    if (lastDismissed && (Date.now() - lastDismissed) < APP_PROMO_INTERVAL_MS) {
      return;
    }
  } catch {}

  setTimeout(() => {
    if (!document.body.classList.contains('watch-mode')) {
      modal.style.display = 'flex';
    }
  }, 1200);
}

function openAppPromoModal() {
  if (typeof closeMobileSidebar === 'function') closeMobileSidebar();
  const modal = document.getElementById('appPromoModal');
  if (modal) modal.style.display = 'flex';
}

function dismissAppPromo() {
  const modal = document.getElementById('appPromoModal');
  if (modal) modal.style.display = 'none';
  try {
    localStorage.setItem(APP_PROMO_KEY, String(Date.now()));
  } catch {}
}

function triggerPwaFromPromo() {
  dismissAppPromo();
  installPwaApp();
}

document.addEventListener('DOMContentLoaded', () => {
  let saved = 'light';
  try { saved = localStorage.getItem(THEME_KEY) || 'light'; } catch { }
  applyTheme(saved);
  initPwa();
  initAppPromoPopup();
  initTvRemoteNavigation();
  initMobileBottomNavBehavior();
  initWatchSwipeToPip();
  initPipDrag();
  readStateFromUrl();
  renderCurrentRoute();
});
