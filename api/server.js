import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import apiDocs from './docs.json' with { type: 'json' };

const HDPLAY4U_BASE = process.env.HDPLAY4U_BASE || "https://hdplay4u.tv";
const MOVIELINKBD_BASE = process.env.MOVIELINKBD_BASE || "https://movielinkbd.tv";
const TMDB_API_KEY = process.env.TMDB_API_KEY || "603012c6211557c86f04a30876807052";
const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMG = "https://image.tmdb.org/t/p";

const tmdbFindCache = new Map();
const tmdbDetailCache = new Map();
const TMDB_CACHE_MAX = 500;

const extractImdbIdFromUrl = (rawUrl) => {
    const m = String(rawUrl || '').match(/\b(tt\d{5,})\b/i);
    return m ? m[1] : null;
};

const tmdbFindByImdb = async (imdbId, preferredType = 'movie') => {
    if (!imdbId) return null;
    const cacheKey = `${imdbId}:${preferredType}`;
    if (tmdbFindCache.has(cacheKey)) return tmdbFindCache.get(cacheKey);
    try {
        const res = await fetch(`${TMDB_BASE}/find/${encodeURIComponent(imdbId)}?external_source=imdb_id&api_key=${TMDB_API_KEY}`);
        if (!res.ok) return null;
        const data = await res.json();
        const match = preferredType === 'series'
            ? (data.tv_results?.[0] || data.movie_results?.[0])
            : (data.movie_results?.[0] || data.tv_results?.[0]);
        if (!match) {
            tmdbFindCache.set(cacheKey, null);
            return null;
        }
        const mediaType = data.tv_results?.[0] && (preferredType === 'series' || !data.movie_results?.[0]) ? 'tv' : 'movie';
        let chosenBackdropPath = match.backdrop_path || null;
        try {
            const imgRes = await fetch(`${TMDB_BASE}/${mediaType}/${match.id}/images?api_key=${TMDB_API_KEY}&include_image_language=en,null`);
            if (imgRes.ok) {
                const imgData = await imgRes.json();
                chosenBackdropPath = pickTmdbBackdropPath(imgData, chosenBackdropPath);
            }
        } catch { }
        const info = {
            tmdb_id: match.id,
            media_type: mediaType,
            backdrop: chosenBackdropPath ? `${TMDB_IMG}/w780${chosenBackdropPath}` : null,
            poster: match.poster_path ? `${TMDB_IMG}/w500${match.poster_path}` : null,
            overview: match.overview || null,
            vote_average: match.vote_average ? Number(match.vote_average.toFixed(1)) : null,
            vote_count: match.vote_count ?? null,
            release_date: match.release_date || match.first_air_date || null
        };
        if (tmdbFindCache.size >= TMDB_CACHE_MAX) {
            const oldest = tmdbFindCache.keys().next().value;
            if (oldest) tmdbFindCache.delete(oldest);
        }
        tmdbFindCache.set(cacheKey, info);
        return info;
    } catch {
        return null;
    }
};

const pickTmdbBackdropPath = (imagesObj, fallbackPath = null) => {
    const list = Array.isArray(imagesObj?.backdrops) ? imagesObj.backdrops : [];
    const enMatch = list.find(b => b && b.iso_639_1 === 'en' && b.file_path);
    if (enMatch) return enMatch.file_path;
    const nullMatch = list.find(b => b && (b.iso_639_1 === null || b.iso_639_1 === '') && b.file_path);
    if (nullMatch) return nullMatch.file_path;
    return fallbackPath || null;
};

const enrichItemsWithTmdb = async (items) => {
    if (!Array.isArray(items) || items.length === 0) return items;
    return Promise.all(items.map(async (item) => {
        const imdbId = item.imdb_id || extractImdbIdFromUrl(item.link);
        if (!imdbId) return item;
        const tmdb = await tmdbFindByImdb(imdbId, item.type);
        if (!tmdb) return { ...item, imdb_id: imdbId };
        return {
            ...item,
            imdb_id: imdbId,
            tmdb_id: item.tmdb_id || tmdb.tmdb_id,
            image: tmdb.poster || item.image,
            backdrop: tmdb.backdrop || item.backdrop || tmdb.poster || item.image,
            overview: item.overview || tmdb.overview,
            rating: tmdb.vote_average ? String(tmdb.vote_average) : item.rating,
            vote_count: tmdb.vote_count
        };
    }));
};

const fetchTmdbFullDetails = async (tmdbId, imdbId, type = 'movie') => {
    let mediaType = type === 'series' ? 'tv' : 'movie';
    let resolvedId = tmdbId;
    if (!resolvedId && imdbId) {
        const found = await tmdbFindByImdb(imdbId, type);
        if (found) {
            resolvedId = found.tmdb_id;
            mediaType = found.media_type;
        }
    }
    if (!resolvedId) return null;

    const cacheKey = `${mediaType}:${resolvedId}`;
    if (tmdbDetailCache.has(cacheKey)) return tmdbDetailCache.get(cacheKey);

    try {
        const url = `${TMDB_BASE}/${mediaType}/${resolvedId}?api_key=${TMDB_API_KEY}&append_to_response=credits,keywords,videos,release_dates,content_ratings,images&include_image_language=en,null`;
        const res = await fetch(url);
        if (!res.ok) return null;
        const d = await res.json();

        const crew = Array.isArray(d.credits?.crew) ? d.credits.crew : [];
        let directors = crew.filter(c => c.job === 'Director').map(c => c.name);
        if (directors.length === 0 && Array.isArray(d.created_by)) {
            directors = d.created_by.map(c => c.name).filter(Boolean);
        }

        const cast = (Array.isArray(d.credits?.cast) ? d.credits.cast : []).slice(0, 12).map(c => ({
            name: c.name,
            character: c.character || null,
            profile_url: c.profile_path ? `${TMDB_IMG}/w185${c.profile_path}` : null
        }));

        const rawKw = mediaType === 'tv' ? d.keywords?.results : d.keywords?.keywords;
        const keywords = (Array.isArray(rawKw) ? rawKw : []).map(k => k.name).filter(Boolean);

        let contentRating = null;
        if (mediaType === 'tv' && Array.isArray(d.content_ratings?.results)) {
            const us = d.content_ratings.results.find(r => r.iso_3166_1 === 'US') || d.content_ratings.results.find(r => r.iso_3166_1 === 'IN');
            contentRating = us?.rating || null;
        } else if (mediaType === 'movie' && Array.isArray(d.release_dates?.results)) {
            const us = d.release_dates.results.find(r => r.iso_3166_1 === 'US') || d.release_dates.results.find(r => r.iso_3166_1 === 'IN');
            const cert = us?.release_dates?.find(rd => rd.certification)?.certification;
            contentRating = cert || null;
        }

        const ytVideo = (Array.isArray(d.videos?.results) ? d.videos.results : []).find(v => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'));

        const voteAvg = typeof d.vote_average === 'number' && d.vote_average > 0 ? Number(d.vote_average.toFixed(1)) : null;
        const chosenBackdropPath = pickTmdbBackdropPath(d.images, d.backdrop_path);
        const details = {
            tmdb_id: d.id,
            title: d.title || d.name || null,
            tagline: d.tagline || null,
            overview: d.overview || null,
            poster: d.poster_path ? `${TMDB_IMG}/w500${d.poster_path}` : null,
            backdrop: chosenBackdropPath ? `${TMDB_IMG}/w780${chosenBackdropPath}` : null,
            rating: voteAvg ? String(voteAvg) : null,
            user_score_percent: voteAvg ? Math.round(voteAvg * 10) : null,
            vote_count: d.vote_count ?? null,
            popularity: d.popularity ? Math.round(d.popularity) : null,
            content_rating: contentRating,
            release_date: d.release_date || d.first_air_date || null,
            runtime_minutes: d.runtime || (Array.isArray(d.episode_run_time) ? d.episode_run_time[0] : null) || null,
            status: d.status || null,
            genres: Array.isArray(d.genres) ? d.genres.map(g => g.name).filter(Boolean) : [],
            languages: Array.isArray(d.spoken_languages) ? d.spoken_languages.map(l => l.english_name || l.name).filter(Boolean) : [],
            directors,
            cast,
            keywords,
            trailer_url: ytVideo ? `https://www.youtube.com/watch?v=${ytVideo.key}` : null
        };

        if (tmdbDetailCache.size >= TMDB_CACHE_MAX) {
            const oldest = tmdbDetailCache.keys().next().value;
            if (oldest) tmdbDetailCache.delete(oldest);
        }
        tmdbDetailCache.set(cacheKey, details);
        return details;
    } catch {
        return null;
    }
};

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Max-Age': '86400'
};

const jsonResponse = (data, status = 200, extraHeaders = {}) =>
    new Response(JSON.stringify(data, null, 2), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...CORS_HEADERS,
            ...extraHeaders
        }
    });

// Fast pure-JS HTML helpers to avoid heavy DOM parsing on large pages (prevents CF Error 1102 10ms CPU limit)
const decodeBasicEntities = (str) => {
    if (!str) return '';
    return str
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/&nbsp;/g, ' ');
};

const stripTagsClean = (str) => {
    if (!str) return '';
    return decodeBasicEntities(str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
};

const getAttr = (tagOrHtml, attrName) => {
    if (!tagOrHtml) return null;
    const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
    const m = tagOrHtml.match(re);
    if (!m) return null;
    return decodeBasicEntities(m[1] ?? m[2] ?? m[3] ?? '');
};

// High-speed Cheerio HTML loader: strips scripts, styles, SVG, and comments and uses htmlparser2 (xmlMode: true)
const loadHtml = (rawHtml, keepScripts = false) => {
    if (!rawHtml || typeof rawHtml !== 'string') return cheerio.load('');
    if (keepScripts) return cheerio.load(rawHtml, { xmlMode: true, decodeEntities: false }, false);
    const cleaned = rawHtml
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<svg[\s\S]*?<\/svg>/gi, '')
        .replace(/\s{2,}/g, ' ');
    return cheerio.load(cleaned, { xmlMode: true, decodeEntities: false }, false);
};

// Edge & Memory Caching layer: Prevents Cloudflare Error 1102 (10ms CPU limit) by serving hot data in < 10ms with 0 CPU
const memoryCache = new Map();
const MEMORY_CACHE_MAX_SIZE = 300;

const getCachedResponse = (urlStr) => {
    const memHit = memoryCache.get(urlStr);
    if (memHit && Date.now() < memHit.expiry) {
        return jsonResponse(memHit.data, 200, { 'X-HDPlay4u-Cache': 'HIT-MEMORY' });
    }
    return null;
};

const putCachedResponse = (urlStr, data, ttlSeconds = 900) => {
    if (memoryCache.size >= MEMORY_CACHE_MAX_SIZE) {
        const oldest = memoryCache.keys().next().value;
        if (oldest) memoryCache.delete(oldest);
    }
    memoryCache.set(urlStr, {
        data,
        expiry: Date.now() + (ttlSeconds * 1000)
    });
};

const getHeaders = (refererUrl, extra = {}) => ({
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': refererUrl || 'https://google.com',
    ...extra
});

const fetchText = async (url, options = {}) => {
    const res = await fetch(url, {
        redirect: 'follow',
        ...options
    });
    if (!res.ok) {
        const err = new Error(`Request failed with status code ${res.status}`);
        err.status = res.status;
        throw err;
    }
    return res.text();
};

const handleScraperError = (err, contextMessage) => {
    const statusCode = err.status || 500;
    let message = contextMessage;
    if (statusCode === 404) {
        message = "Target resource or page not found";
    } else if (statusCode === 403) {
        message = "Access blocked by target server (Cloudflare / WAF)";
    }
    return jsonResponse({
        error: message,
        upstream_status: statusCode,
        details: err.message
    }, statusCode);
};

// ==========================================
// HDPLAY4U SCRAPER (https://hdplay4u.tv)
// ==========================================

const normalizeHdPlay4uUrl = (rawUrl) => {
    if (!rawUrl) return `${HDPLAY4U_BASE}/`;
    const trimmed = String(rawUrl).trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        try {
            const parsed = new URL(trimmed);
            return `${HDPLAY4U_BASE}${parsed.pathname}${parsed.search}`;
        } catch {
            return trimmed;
        }
    }
    return `${HDPLAY4U_BASE}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
};

const unsealHdPlay4uUrl = (sealed, key = 'pa4u-stream-seal-v1') => {
    if (!sealed || typeof sealed !== 'string') return sealed || null;
    if (!sealed.startsWith('pa!~')) return sealed;
    try {
        let b64 = sealed.slice(4).replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        const raw = atob(b64);
        let out = '';
        for (let i = 0; i < raw.length; i++) {
            out += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
        }
        return out;
    } catch {
        return sealed;
    }
};

const extractHdPlay4uGlobalJson = (rawHtml, varName) => {
    if (!rawHtml) return null;
    const marker = `window.${varName}`;
    const idx = rawHtml.indexOf(marker);
    if (idx === -1) return null;
    const eqIdx = rawHtml.indexOf('=', idx + marker.length);
    if (eqIdx === -1) return null;
    const jsonStart = rawHtml.indexOf('{', eqIdx);
    if (jsonStart === -1) return null;

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = jsonStart; i < rawHtml.length; i++) {
        const ch = rawHtml[i];
        if (inString) {
            if (escaped) {
                escaped = false;
            } else if (ch === '\\') {
                escaped = true;
            } else if (ch === '"') {
                inString = false;
            }
            continue;
        }
        if (ch === '"') {
            inString = true;
        } else if (ch === '{') {
            depth++;
        } else if (ch === '}') {
            depth--;
            if (depth === 0) {
                try {
                    return JSON.parse(rawHtml.slice(jsonStart, i + 1));
                } catch {
                    return null;
                }
            }
        }
    }
    return null;
};

const getHdPlay4uSealKey = (rawHtml) => {
    const m = rawHtml.match(/window\.__PA_SEAL_KEY__\s*=\s*["']([^"']+)["']/);
    return m ? m[1] : 'pa4u-stream-seal-v1';
};

const parseHdPlay4uCard = ($, el) => {
    const anchor = $(el);
    const href = anchor.attr('href');
    if (!href) return null;
    const link = normalizeHdPlay4uUrl(href);
    const title = anchor.find('.poster-name').first().text().replace(/\s+/g, ' ').trim()
        || anchor.attr('aria-label')?.trim()
        || anchor.find('img').attr('alt')?.trim()
        || '';
    if (!title) return null;

    const img = anchor.find('img').first();
    const image = img.attr('src') || img.attr('data-src') || null;
    const ageRating = anchor.find('.badge-age').first().text().trim() || null;
    const seasonTag = anchor.find('.badge-season').first().text().trim() || null;
    const subText = anchor.find('.poster-sub').first().text().replace(/\s+/g, ' ').trim() || null;
    const languages = anchor.find('.badge-lang').map((_, l) => $(l).text().trim()).get().filter(Boolean);
    const isSeries = href.startsWith('/series/');

    let releaseYear = null;
    if (subText) {
        const ym = subText.match(/\b(19|20)\d{2}\b/);
        if (ym) releaseYear = ym[0];
    }

    return {
        title,
        link,
        image,
        type: isSeries ? 'series' : 'movie',
        release_year: releaseYear,
        age_rating: ageRating,
        season_tag: seasonTag,
        subtitle: subText,
        languages,
        source: 'HDPlay4u'
    };
};

const extractHdPlay4uFilters = ($) => {
    const categories = [];
    const industries = [];
    const languages = [];
    const genres = [];
    const seen = { cat: new Set(), type: new Set(), industry: new Set(), lang: new Set(), genre: new Set() };

    $('a[href]').each((_, a) => {
        const href = $(a).attr('href') || '';
        if (!href.includes('cat=') && !href.includes('type=') && !href.includes('industry=') && !href.includes('lang=') && !href.includes('genre=')) {
            return;
        }
        let parsed;
        try {
            parsed = new URL(href, HDPLAY4U_BASE);
        } catch {
            return;
        }

        const countText = $(a).find('.count, .badge, span').last().text().trim();
        let rawText = $(a).text().replace(/\s+/g, ' ').trim();
        let count = null;
        if (countText && /^\d+$/.test(countText)) {
            count = Number(countText);
            rawText = rawText.replace(new RegExp(`\\s*${countText}$`), '').trim();
        } else {
            const m = rawText.match(/^(.*?)\s+(\d+)$/);
            if (m) {
                rawText = m[1].trim();
                count = Number(m[2]);
            }
        }
        if (!rawText) return;

        const absUrl = normalizeHdPlay4uUrl(href);
        if (parsed.searchParams.has('cat')) {
            const slug = parsed.searchParams.get('cat');
            if (slug && !seen.cat.has(slug)) {
                seen.cat.add(slug);
                categories.push({ name: rawText, slug, param: 'cat', count, url: absUrl });
            }
        } else if (parsed.searchParams.has('type')) {
            const slug = parsed.searchParams.get('type');
            if (slug && !seen.type.has(slug)) {
                seen.type.add(slug);
                categories.push({ name: rawText, slug, param: 'type', count, url: absUrl });
            }
        } else if (parsed.searchParams.has('industry')) {
            const slug = parsed.searchParams.get('industry');
            if (slug && !seen.industry.has(slug)) {
                seen.industry.add(slug);
                industries.push({ name: rawText, slug, count, url: absUrl });
            }
        } else if (parsed.searchParams.has('lang')) {
            const slug = parsed.searchParams.get('lang');
            if (slug && !seen.lang.has(slug)) {
                seen.lang.add(slug);
                languages.push({ name: rawText, slug, count, url: absUrl });
            }
        } else if (parsed.searchParams.has('genre')) {
            const slug = parsed.searchParams.get('genre');
            if (slug && !seen.genre.has(slug)) {
                seen.genre.add(slug);
                genres.push({ name: rawText, slug, count, url: absUrl });
            }
        }
    });

    return { categories, industries, languages, genres };
};

const extractHdPlay4uPagination = ($, currentPage = 1) => {
    let maxPage = currentPage;
    $('a[href*="page="]').each((_, a) => {
        try {
            const u = new URL($(a).attr('href'), HDPLAY4U_BASE);
            const p = Number(u.searchParams.get('page'));
            if (Number.isFinite(p) && p > maxPage) maxPage = p;
        } catch { }
    });
    return {
        current_page: currentPage,
        total_pages: maxPage,
        has_prev: currentPage > 1,
        prev_page: currentPage > 1 ? currentPage - 1 : null,
        has_next: currentPage < maxPage,
        next_page: currentPage < maxPage ? currentPage + 1 : null
    };
};

const scrapeHdPlay4uHome = async (params = {}) => {
    const targetUrl = new URL(`${HDPLAY4U_BASE}/`);
    for (const key of ['cat', 'type', 'industry', 'genre', 'lang', 'page']) {
        if (params[key]) targetUrl.searchParams.set(key, params[key]);
    }
    const currentPage = Math.max(1, Number(params.page) || 1);
    const html = await fetchText(targetUrl.toString(), { headers: getHeaders(HDPLAY4U_BASE) });
    const $ = loadHtml(html);

    const items = [];
    const seen = new Set();
    $('a.poster-link[href^="/watch/"], a.poster-link[href^="/series/"]').each((_, el) => {
        const card = parseHdPlay4uCard($, el);
        if (card && !seen.has(card.link)) {
            seen.add(card.link);
            items.push(card);
        }
    });

    const rowTitle = $('.row-head .row-title, .row-head h1, .row-head h2').last().text().replace(/\s+/g, ' ').trim() || 'Now playing';
    const rowCountText = $('.row-head .row-count').last().text().replace(/\s+/g, ' ').trim() || null;
    const filters = extractHdPlay4uFilters($);
    const pagination = extractHdPlay4uPagination($, currentPage);

    const enrichedItems = await enrichItemsWithTmdb(items);

    const sections = enrichedItems.length > 0 ? [{
        id: 'hdplay4u-catalog',
        title: rowTitle,
        row_count_text: rowCountText,
        count: enrichedItems.length,
        items: enrichedItems
    }] : [];

    return {
        source: 'HDPlay4u',
        url: targetUrl.toString(),
        total_sections: sections.length,
        total: enrichedItems.length,
        pagination,
        ...filters,
        sections
    };
};

const searchHdPlay4u = async (query, filters = {}) => {
    const searchUrl = new URL(`${HDPLAY4U_BASE}/api/search.php`);
    searchUrl.searchParams.set('q', query);
    for (const key of ['type', 'genre', 'lang', 'industry', 'page']) {
        if (filters[key]) searchUrl.searchParams.set(key, filters[key]);
    }

    const res = await fetch(searchUrl.toString(), {
        headers: getHeaders(HDPLAY4U_BASE, { Accept: 'application/json' })
    });
    if (!res.ok) {
        const err = new Error(`Request failed with status code ${res.status}`);
        err.status = res.status;
        throw err;
    }
    const data = await res.json();
    const rawItems = Array.isArray(data?.items) ? data.items : [];
    const currentPage = Math.max(1, Number(data?.page || filters.page) || 1);
    const totalPages = Math.max(1, Number(data?.pages) || 1);

    const results = rawItems.map(item => ({
        id: item.id ?? null,
        title: item.title || '',
        link: normalizeHdPlay4uUrl(item.watch || (item.media_type === 'series' ? `/series/${item.imdb_id || item.key}` : `/watch/${item.imdb_id || item.key}`)),
        image: item.poster || item.poster_url || item.poster_sm || null,
        backdrop: item.backdrop || null,
        type: item.media_type === 'series' ? 'series' : 'movie',
        release_year: item.year ? String(item.year) : null,
        runtime: item.runtime || null,
        runtime_minutes: item.runtime_minutes ?? null,
        quality: item.quality || null,
        age_rating: item.age_rating || null,
        languages: item.languages || item.langs || [],
        genres: item.genre_names || [],
        imdb_id: item.imdb_id || item.imdb || null,
        tmdb_id: item.tmdb_id ?? null,
        overview: item.overview || null,
        source: 'HDPlay4u'
    }));

    const enrichedResults = await enrichItemsWithTmdb(results);

    return {
        results: enrichedResults,
        pagination: {
            current_page: currentPage,
            total_pages: totalPages,
            total_found: data?.found ?? results.length,
            has_prev: currentPage > 1,
            prev_page: currentPage > 1 ? currentPage - 1 : null,
            has_next: currentPage < totalPages,
            next_page: currentPage < totalPages ? currentPage + 1 : null
        }
    };
};

const scrapeHdPlay4uDetails = async (rawUrl) => {
    const pageUrl = normalizeHdPlay4uUrl(rawUrl);
    const html = await fetchText(pageUrl, { headers: getHeaders(HDPLAY4U_BASE) });
    const $ = loadHtml(html);

    const playData = extractHdPlay4uGlobalJson(html, '__PA_PLAY__');
    const seriesData = extractHdPlay4uGlobalJson(html, '__PA_SERIES__');
    const item = playData?.item || {};
    const movie = playData?.movie || {};
    const isSeries = Boolean(seriesData || item.is_series || pageUrl.includes('/series/'));

    const title = (isSeries ? (seriesData?.title || item.show_title) : (movie.title || item.title))
        || $('h1').first().text().replace(/\s+/g, ' ').trim()
        || $('title').text().split('—')[0].trim()
        || null;

    const poster = (isSeries ? seriesData?.poster : movie.poster_url)
        || item.poster
        || item.portrait
        || $('meta[property="og:image"]').attr('content')
        || null;

    const backdrop = (isSeries ? seriesData?.backdrop : movie.cover_url)
        || item.cover
        || item.landscape
        || poster;

    const releaseDate = movie.release_date || item.release_date || null;
    const releaseYear = releaseDate ? (releaseDate.match(/\b(19|20)\d{2}\b/)?.[0] || null) : null;

    const languages = Array.isArray(item.languages)
        ? item.languages.map(l => typeof l === 'string' ? l : (l.name || l.code)).filter(Boolean)
        : [];
    const qualities = Array.isArray(item.qualities)
        ? item.qualities.map(q => typeof q === 'string' ? q : (q.label || q.slug)).filter(Boolean)
        : [];

    const imdbId = movie.imdb_id || seriesData?.imdb_id || item.imdb_id || extractImdbIdFromUrl(pageUrl);
    const tmdbId = movie.tmdb_id || item.tmdb_id || null;
    const tmdbFull = await fetchTmdbFullDetails(tmdbId, imdbId, isSeries ? 'series' : 'movie');

    return {
        source: 'HDPlay4u',
        url: pageUrl,
        title: tmdbFull?.title || title,
        type: isSeries ? 'series' : 'movie',
        imdb_id: imdbId,
        tmdb_id: tmdbFull?.tmdb_id || tmdbId,
        release_date: tmdbFull?.release_date || releaseDate,
        release_year: (tmdbFull?.release_date || releaseDate || '').match(/\b(19|20)\d{2}\b/)?.[0] || releaseYear,
        runtime_minutes: tmdbFull?.runtime_minutes || movie.runtime_minutes || item.runtime_minutes || null,
        quality: item.print_name || qualities[qualities.length - 1] || null,
        qualities,
        rating: tmdbFull?.rating || (item.vote_average ? String(item.vote_average) : null),
        user_score_percent: tmdbFull?.user_score_percent ?? null,
        vote_count: tmdbFull?.vote_count ?? null,
        popularity: tmdbFull?.popularity ?? null,
        age_rating: tmdbFull?.content_rating || item.age_rating || null,
        tagline: tmdbFull?.tagline || item.tagline || null,
        synopsis: tmdbFull?.overview || (isSeries ? seriesData?.overview : movie.overview) || item.overview || $('meta[name="description"]').attr('content') || null,
        poster: tmdbFull?.poster || poster,
        backdrop: tmdbFull?.backdrop || backdrop,
        trailer_url: tmdbFull?.trailer_url || (item.trailer_key ? `https://www.youtube.com/watch?v=${item.trailer_key}` : null),
        genres: tmdbFull?.genres?.length ? tmdbFull.genres : (Array.isArray(item.categories) ? item.categories : []),
        languages: tmdbFull?.languages?.length ? tmdbFull.languages : languages,
        industry: item.industry || null,
        status: tmdbFull?.status || null,
        cast: tmdbFull?.cast?.length ? tmdbFull.cast : (Array.isArray(item.cast) ? item.cast : []),
        directors: tmdbFull?.directors?.length ? tmdbFull.directors : (Array.isArray(item.directors) ? item.directors : []),
        keywords: tmdbFull?.keywords || []
    };
};

const decodeMovieLinkBdLcg = (b64, seedHex, roundsStr) => {
    try {
        let s = parseInt(seedHex, 16);
        const r = parseInt(roundsStr, 10) || 0;
        for (let i = 0; i < r; i++) s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            bytes[i] = bin.charCodeAt(i) ^ ((s >>> 16) & 0xff);
        }
        return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        return null;
    }
};

const parseMovieLinkBdEmbeds = (rawHtml) => {
    const embeds = [];
    const seen = new Set();
    const addEmbed = (rawUrl) => {
        if (!rawUrl || typeof rawUrl !== 'string') return;
        const clean = decodeBasicEntities(rawUrl.trim());
        if (!/^https?:\/\//i.test(clean)) return;
        if (/(googletagmanager|google-analytics|doubleclick|facebook|twitter|schema\.org)/i.test(clean)) return;
        if (/\.(?:jpg|jpeg|png|webp|gif|svg|css|js|ico|woff2?)(\?|$)/i.test(clean)) return;
        if (!seen.has(clean)) {
            seen.add(clean);
            embeds.push(clean);
        }
    };

    const inlineMatch = rawHtml.match(/<script[^>]*id=["']mlbdInlinePlayerData["'][^>]*>([\s\S]*?)<\/script>/i);
    if (inlineMatch) {
        const tagMatch = inlineMatch[0].match(/<script[^>]+>/i)?.[0] || '';
        const seedMatch = tagMatch.match(/data-seed=["']([^"']+)["']/i);
        const roundsMatch = tagMatch.match(/data-rounds=["']([^"']+)["']/i);
        const content = inlineMatch[1].trim();
        let parsed = null;
        if (seedMatch) {
            parsed = decodeMovieLinkBdLcg(content, seedMatch[1], roundsMatch ? roundsMatch[1] : '0');
        } else {
            try { parsed = JSON.parse(content); } catch { parsed = null; }
        }
        if (parsed) {
            const walk = (node) => {
                if (!node) return;
                if (typeof node === 'string') {
                    if (/^https?:\/\//i.test(node) && /(embed|player|fsl|stream|watch|video|iframe|play|file)/i.test(node)) {
                        addEmbed(node);
                    }
                    return;
                }
                if (Array.isArray(node)) {
                    for (const item of node) walk(item);
                    return;
                }
                if (typeof node === 'object') {
                    for (const [k, v] of Object.entries(node)) {
                        if (typeof v === 'string' && /(embed|iframe|player|stream|src|url|link)/i.test(k)) {
                            addEmbed(v);
                        } else {
                            walk(v);
                        }
                    }
                }
            };
            walk(parsed);
        }
    }

    for (const m of rawHtml.matchAll(/<iframe[^>]+(?:src|data-src)=["']([^"']+)["']/gi)) {
        addEmbed(m[1]);
    }

    return embeds;
};

const scrapeMovieLinkBdEmbed = async (title, year = null, type = null) => {
    if (!title) return null;
    const startMs = Date.now();
    const cleanQuery = String(title).replace(/\(\d{4}\)/g, '').replace(/[:\-–—]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleanQuery) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
        const searchUrl = `${MOVIELINKBD_BASE}/search?q=${encodeURIComponent(cleanQuery)}`;
        const searchHtml = await fetchText(searchUrl, {
            headers: getHeaders(MOVIELINKBD_BASE),
            signal: controller.signal
        });
        const $ = loadHtml(searchHtml);
        const candidates = [];
        $('a[href*="/movie/"], a[href*="/series/"]').each((_, a) => {
            const href = $(a).attr('href');
            if (!href) return;
            const abs = href.startsWith('http') ? href : `${MOVIELINKBD_BASE}${href.startsWith('/') ? '' : '/'}${href}`;
            const cardText = $(a).text().replace(/\s+/g, ' ').trim() || $(a).attr('title') || '';
            if (cardText && !candidates.some(c => c.url === abs)) {
                candidates.push({ url: abs, text: cardText });
            }
        });

        if (candidates.length === 0) return null;
        const qTokens = cleanQuery.toLowerCase().split(/\s+/).filter(Boolean);
        let best = candidates[0];
        let bestScore = -1;
        for (const c of candidates) {
            const low = c.text.toLowerCase();
            let score = 0;
            for (const tok of qTokens) {
                if (low.includes(tok)) score += 2;
            }
            if (year && low.includes(String(year))) score += 2;
            if (type === 'series' && c.url.includes('/series/')) score += 1;
            if (type === 'movie' && c.url.includes('/movie/')) score += 1;
            if (score > bestScore) {
                bestScore = score;
                best = c;
            }
        }

        const pageHtml = await fetchText(best.url, {
            headers: getHeaders(MOVIELINKBD_BASE),
            signal: controller.signal
        });
        const embeds = parseMovieLinkBdEmbeds(pageHtml);
        const embedLink = embeds[0] || null;
        if (!embedLink) return null;

        return {
            server: 'Server 2 • MovieLinkBD',
            language: 'Multi Audio',
            languages: [],
            quality: 'HD',
            qualities: [],
            link: embedLink,
            type: 'embed',
            source: 'MovieLinkBD',
            page_url: best.url,
            response_time_ms: Date.now() - startMs,
            is_bypassed: true
        };
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
};

const scrapeHdPlay4uStreams = async (rawUrl, hint = {}) => {
    const pageUrl = normalizeHdPlay4uUrl(rawUrl);
    const s1Start = Date.now();

    const mlbdPromise = hint.title
        ? scrapeMovieLinkBdEmbed(hint.title, hint.year, hint.type)
        : null;

    const html = await fetchText(pageUrl, { headers: getHeaders(HDPLAY4U_BASE) });
    const s1Ms = Date.now() - s1Start;
    const playData = extractHdPlay4uGlobalJson(html, '__PA_PLAY__');
    const seriesData = extractHdPlay4uGlobalJson(html, '__PA_SERIES__');

    const item = playData?.item || {};
    const movie = playData?.movie || {};
    const isSeries = Boolean(seriesData || item.is_series || pageUrl.includes('/series/'));
    const embedUrl = playData?.embed_url ? normalizeHdPlay4uUrl(playData.embed_url) : pageUrl;

    const langs = Array.isArray(item.languages)
        ? item.languages.map(l => typeof l === 'string' ? l : (l.name || l.code)).filter(Boolean)
        : [];
    const quals = Array.isArray(item.qualities)
        ? item.qualities.map(q => typeof q === 'string' ? q : (q.label || q.slug)).filter(Boolean)
        : [];

    const imdbId = movie.imdb_id || seriesData?.imdb_id || item.imdb_id || extractImdbIdFromUrl(pageUrl);
    const tmdbId = movie.tmdb_id || item.tmdb_id || null;
    const resolvedTitleHint = movie.title || item.title || seriesData?.title || hint.title || null;
    const resolvedYearHint = ((movie.release_date || item.release_date || '').match(/\b(19|20)\d{2}\b/)?.[0]) || hint.year || null;

    const [tmdbFull, mlbdServer] = await Promise.all([
        fetchTmdbFullDetails(tmdbId, imdbId, isSeries ? 'series' : 'movie'),
        mlbdPromise || scrapeMovieLinkBdEmbed(resolvedTitleHint, resolvedYearHint, isSeries ? 'series' : 'movie')
    ]);

    const streams = [];
    if (embedUrl) {
        streams.push({
            server: 'Server 1 • HDPlay4u',
            language: langs.join(', ') || 'Multi Audio',
            languages: langs,
            quality: quals.join(', ') || item.print_name || 'HD',
            qualities: quals,
            link: embedUrl,
            type: 'embed',
            source: 'HDPlay4u',
            response_time_ms: s1Ms,
            is_bypassed: true
        });
    }
    if (mlbdServer && mlbdServer.link) {
        streams.push(mlbdServer);
    }

    // Order by fastest response time (randomized tie-breaker)
    streams.sort((a, b) => (a.response_time_ms ?? 9999) - (b.response_time_ms ?? 9999));

    const subtitles = Array.isArray(item.subtitles) ? item.subtitles : [];
    const resolvedTitle = tmdbFull?.title || movie.title || item.title || seriesData?.title || null;
    const resolvedPoster = tmdbFull?.poster || movie.poster_url || item.poster || seriesData?.poster || null;
    const resolvedBackdrop = tmdbFull?.backdrop || movie.cover_url || item.cover || seriesData?.backdrop || resolvedPoster;
    const resolvedReleaseDate = tmdbFull?.release_date || movie.release_date || item.release_date || null;
    const resolvedRuntime = tmdbFull?.runtime_minutes || movie.runtime_minutes || item.runtime_minutes || null;
    const primaryEmbed = streams[0]?.link || embedUrl;

    return {
        source: 'HDPlay4u',
        url: pageUrl,
        title: resolvedTitle,
        thumbnail_image: resolvedBackdrop,
        embed_url: primaryEmbed,
        embed_player: {
            url: primaryEmbed,
            iframe: `<iframe src="${primaryEmbed}" width="100%" height="100%" frameborder="0" allowfullscreen></iframe>`
        },
        metadata: {
            title: resolvedTitle,
            tagline: tmdbFull?.tagline || item.tagline || null,
            poster: resolvedPoster,
            backdrop: resolvedBackdrop,
            synopsis: tmdbFull?.overview || movie.overview || item.overview || seriesData?.overview || null,
            rating: tmdbFull?.rating || (item.vote_average ? String(item.vote_average) : null),
            user_score_percent: tmdbFull?.user_score_percent ?? null,
            vote_count: tmdbFull?.vote_count ?? null,
            popularity: tmdbFull?.popularity ?? null,
            content_rating: tmdbFull?.content_rating || item.age_rating || null,
            release_year: (resolvedReleaseDate || '').match(/\b(19|20)\d{2}\b/)?.[0] || null,
            duration: resolvedRuntime ? `${resolvedRuntime} min` : null,
            quality: item.print_name || null,
            status: tmdbFull?.status || null,
            genres: tmdbFull?.genres?.length ? tmdbFull.genres : (Array.isArray(item.categories) ? item.categories : []),
            languages: tmdbFull?.languages?.length ? tmdbFull.languages : langs,
            directors: tmdbFull?.directors?.length ? tmdbFull.directors : (Array.isArray(item.directors) ? item.directors : []),
            cast: tmdbFull?.cast?.length ? tmdbFull.cast : (Array.isArray(item.cast) ? item.cast : []),
            keywords: tmdbFull?.keywords || [],
            trailer_url: tmdbFull?.trailer_url || null
        },
        subtitles,
        streams
    };
};

// ==========================================
// RENDER NODE.JS REQUEST HANDLER & SERVER
// ==========================================

const webRoot = path.resolve(process.cwd(), '..', 'web');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8'
};

const serveLocalWebAsset = async (targetPath) => {
    if (process.env.RENDER === 'true') return null;
    const filePath = targetPath === '/' ? '/index.html' : targetPath;
    const safePath = path.join(webRoot, path.normalize(filePath).replace(/^(\.\.(\/|\\|$))+/, ''));
    try {
        const data = await fs.readFile(safePath);
        const ext = path.extname(safePath).toLowerCase();
        const contentType = filePath === '/manifest.json'
            ? 'application/manifest+json; charset=utf-8'
            : (MIME_TYPES[ext] || 'application/octet-stream');
        return new Response(data, {
            status: 200,
            headers: {
                'Content-Type': contentType,
                ...(filePath === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {}),
                ...CORS_HEADERS
            }
        });
    } catch {
        return null;
    }
};

const handleRequest = async (request) => {
    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const rawPathname = url.pathname.replace(/\/+$/, '') || '/';
    const proto = request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
    const baseUrl = `${proto}://${host}`;

    if (rawPathname === '/health' || rawPathname === '/healthz') {
        return jsonResponse({
            status: 'ok',
            service: 'HDPlay4u API',
            runtime: 'node',
            uptime_seconds: Math.round(process.uptime()),
            timestamp: new Date().toISOString()
        });
    }

    if (
        request.method === 'GET' &&
        rawPathname.startsWith('/api/') &&
        rawPathname !== '/api/streams'
    ) {
        const cachedRes = getCachedResponse(request.url);
        if (cachedRes) return cachedRes;
    }

    const sendApiResponse = (data, ttlSeconds = 900, status = 200) => {
        if (status === 200 && request.method === 'GET' && ttlSeconds > 0) {
            putCachedResponse(request.url, data, ttlSeconds);
        }
        return jsonResponse(data, status);
    };

    try {
        const sendJsonSpec = () => {
            const docsPayload = JSON.parse(
                JSON.stringify(apiDocs).replace(/http:\/\/localhost:3000/g, baseUrl)
            );
            return jsonResponse({ base_url: `${baseUrl}/api`, ...docsPayload });
        };

        // 1. API Status (/api) & API Spec (/api/docs, /docs.json)
        if (rawPathname === '/api') {
            return jsonResponse({
                status: 'online',
                service: 'HDPlay4u API',
                version: '2.0.0',
                timestamp: new Date().toISOString()
            });
        }

        if (rawPathname === '/api/docs' || rawPathname === '/docs.json') {
            return sendJsonSpec();
        }

        // 2. Root & Static Assets (Local dev serves ../web; Render serves API status)
        if (rawPathname === '/' || rawPathname === '/index.html') {
            if (url.searchParams.get('format') === 'json') return sendJsonSpec();
            const res = await serveLocalWebAsset('/index.html');
            if (res) return res;
            return jsonResponse({
                status: 'online',
                service: 'HDPlay4u API',
                version: '2.0.0',
                health: `${baseUrl}/health`,
                docs: `${baseUrl}/api/docs`,
                timestamp: new Date().toISOString()
            });
        }

        if (rawPathname === '/api.html' || rawPathname === '/docs' || rawPathname === '/docs.html') {
            if (url.searchParams.get('format') === 'json') return sendJsonSpec();
            const res = await serveLocalWebAsset('/api.html');
            if (res) return res;
        }

        // 3. Enforce /api/* prefix for scraper endpoints
        if (!rawPathname.startsWith('/api/')) {
            if (['/home', '/latest', '/movies', '/series', '/filters', '/search', '/details', '/streams'].includes(rawPathname)) {
                return jsonResponse({
                    error: "All API requests must use the '/api' prefix.",
                    example: `${baseUrl}/api/home`,
                    required_url: `${baseUrl}/api${rawPathname}${url.search}`
                }, 400);
            }

            const res = await serveLocalWebAsset(rawPathname);
            if (res) return res;
            return jsonResponse({ error: "Resource not found" }, 404);
        }

        const pathname = rawPathname.slice(4);

        // 4. SCRAPER API ENDPOINTS (/api/*)
        if (pathname === '/home' || pathname === '/latest' || pathname === '/movies' || pathname === '/series') {
            try {
                const forcedCat = pathname === '/latest' ? 'latest' : url.searchParams.get('cat');
                const forcedType = pathname === '/movies'
                    ? 'movie'
                    : pathname === '/series'
                        ? 'series'
                        : url.searchParams.get('type');
                const data = await scrapeHdPlay4uHome({
                    cat: forcedCat,
                    type: forcedType,
                    industry: url.searchParams.get('industry'),
                    genre: url.searchParams.get('genre'),
                    lang: url.searchParams.get('lang'),
                    page: url.searchParams.get('page')
                });
                return sendApiResponse(data, 600);
            } catch (err) {
                return handleScraperError(err, "Failed to scrape catalog");
            }
        }

        if (pathname === '/filters') {
            try {
                const html = await fetchText(`${HDPLAY4U_BASE}/`, { headers: getHeaders(HDPLAY4U_BASE) });
                const $ = loadHtml(html);
                const filters = extractHdPlay4uFilters($);
                return sendApiResponse({
                    source: "HDPlay4u",
                    url: `${HDPLAY4U_BASE}/`,
                    ...filters
                }, 1800);
            } catch (err) {
                return handleScraperError(err, "Failed to scrape filters");
            }
        }

        if (pathname === '/search') {
            const query = url.searchParams.get('q') || url.searchParams.get('keyword');
            if (!query) return jsonResponse({ error: "Query 'q' is required" }, 400);
            try {
                const { results, pagination } = await searchHdPlay4u(query, {
                    type: url.searchParams.get('type'),
                    genre: url.searchParams.get('genre'),
                    lang: url.searchParams.get('lang'),
                    industry: url.searchParams.get('industry'),
                    page: url.searchParams.get('page')
                });
                return sendApiResponse({ source: "HDPlay4u", query, total: results.length, pagination, results }, 600);
            } catch (err) {
                return handleScraperError(err, "Failed to search");
            }
        }

        if (pathname === '/details') {
            const rawUrl = url.searchParams.get('url');
            if (!rawUrl) return jsonResponse({ error: "URL is required" }, 400);
            try {
                const data = await scrapeHdPlay4uDetails(rawUrl);
                return sendApiResponse(data, 1200);
            } catch (err) {
                return handleScraperError(err, "Failed to load metadata");
            }
        }

        if (pathname === '/streams') {
            const rawUrl = url.searchParams.get('url');
            if (!rawUrl) return jsonResponse({ error: "URL is required" }, 400);
            try {
                const data = await scrapeHdPlay4uStreams(rawUrl, {
                    title: url.searchParams.get('title'),
                    year: url.searchParams.get('year'),
                    type: url.searchParams.get('type')
                });
                return sendApiResponse(data, 0);
            } catch (err) {
                return handleScraperError(err, "Failed to extract embed player from servers");
            }
        }

        if (pathname === '/movielinkbd/embed') {
            const q = url.searchParams.get('q') || url.searchParams.get('title');
            if (!q) return jsonResponse({ error: "Query 'q' or 'title' is required" }, 400);
            try {
                const srv = await scrapeMovieLinkBdEmbed(q, url.searchParams.get('year'), url.searchParams.get('type'));
                return sendApiResponse({ source: 'MovieLinkBD', query: q, stream: srv }, 300);
            } catch (err) {
                return handleScraperError(err, "Failed to extract MovieLinkBD embed");
            }
        }

        return jsonResponse({ error: "API endpoint not found", path: rawPathname }, 404);
    } catch (fatalErr) {
        return jsonResponse({
            error: "Internal Scraper Server Error",
            details: fatalErr?.message || String(fatalErr)
        }, 500);
    }
};

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const server = http.createServer(async (req, res) => {
    try {
        const fullUrl = `http://${req.headers.host || `localhost:${PORT}`}${req.url}`;
        let bodyBuf = undefined;
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            if (chunks.length > 0) bodyBuf = Buffer.concat(chunks);
        }
        const webReq = new Request(fullUrl, {
            method: req.method,
            headers: req.headers,
            ...(bodyBuf ? { body: bodyBuf } : {})
        });
        const webRes = await handleRequest(webReq);
        res.statusCode = webRes.status;
        webRes.headers.forEach((val, key) => res.setHeader(key, val));
        const buf = Buffer.from(await webRes.arrayBuffer());
        res.end(buf);
    } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: err.message }));
    }
});

server.listen(PORT, HOST, () => {
    console.log(`⚡ HDPlay4u API Server running on http://${HOST}:${PORT}`);
});
