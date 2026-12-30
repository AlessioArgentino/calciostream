// StreamFree — risoluzione HLS "pulita" lato server.
//
// Gli embed di StreamFree sono pagine HTML piene di script pubblicitari
// (popunder, analytics, overlay). Qui NON serviamo più l'embed: estraiamo
// direttamente la playlist HLS e proxyamo playlist + segmenti attraverso il
// nostro server, così il frontend riproduce il flusso con un player <video> +
// hls.js tutto nostro (nessun iframe, nessun pop-up, nessuna pubblicità).
//
// Flusso StreamFree:
//   1. GET https://strmfree.st/embed/soccer/<stream_key>1080p
//      -> HTML con la mappa `const _0x = { "<variant>": {_t,_ta,_e,_s,_sa} }`
//   2. GET https://strmfree.st/get-stream-key/<stream_key>
//      -> { server_name: "externalcdn" | "origin" | ..., is_external }
//   3. GET https://strmfree.st/live-externalcdn/<variant>/index.m3u8?_t=...&_ta=...&_e=...&_s=...&_sa=...
//      -> playlist con URL TikTok (contenuto WebP) e frammento #sf=<CDN strmfree.st
//         che serve lo stesso segmento in MPEG-TS puro>
//   4. I segmenti #sf= richiedono il token della playlist e non hanno CORS:
//      vanno proxyati dal nostro server.

import { Readable } from 'node:stream';

export const ORIGIN = 'https://strmfree.st';
export const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

export const QUALITA_ORDINE = ['2160p', '1080p', '720p', '540p', '480p', '360p'];
const QUALITA_RE = /^(2160p|1080p|720p|540p|480p|360p)$/;
const STREAM_KEY_RE = /^[a-z0-9][a-z0-9-]{1,120}$/;

const TOKEN_TTL_MS = 45 * 1000;
const SERVER_TTL_MS = 5 * 60 * 1000;
const QUALITA_TTL_MS = 30 * 1000;

const tokenCache = new Map(); // "key|quality" -> { ts, variants, streamKey }
const serverCache = new Map(); // streamKey -> { ts, data }
const qualitaCache = new Map(); // streamKey -> { ts, qualita }

// Playlist "live vuota": hls.js la ricarica da solo finché non arrivano segmenti.
export const EMPTY_PLAYLIST =
  '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXT-X-MEDIA-SEQUENCE:1\n';

export function isStreamKey(v) {
  return typeof v === 'string' && STREAM_KEY_RE.test(v);
}

export function isQuality(v) {
  return typeof v === 'string' && QUALITA_RE.test(v);
}

async function fetchWithTimeout(url, { referer, timeout = 9000, headers = {} } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    return await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: '*/*',
        ...(referer ? { Referer: referer } : {}),
        ...headers,
      },
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseTokenMap(html) {
  const marker = html.indexOf('const _0x = ');
  if (marker === -1) return null;
  const start = html.indexOf('{', marker);
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let k = start; k < html.length; k++) {
    const c = html[k];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        try {
          const obj = JSON.parse(html.slice(start, k + 1));
          return obj && typeof obj === 'object' ? obj : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function getTokenData(streamKey, quality = '1080p') {
  const embedPath = `/embed/soccer/${streamKey}${quality}`;
  const cacheKey = `${streamKey}|${quality}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < TOKEN_TTL_MS) return cached;

  const res = await fetchWithTimeout(`${ORIGIN}${embedPath}`, { referer: `${ORIGIN}/` });
  if (!res.ok) throw new Error(`embed HTTP ${res.status}`);
  const html = await res.text();
  const variants = parseTokenMap(html);
  if (!variants) throw new Error('mappa token non trovata');
  const keyFromHtml = (html.match(/const STREAM_KEY = '([^']+)'/) || [])[1] || null;
  const data = { ts: Date.now(), variants, streamKey: keyFromHtml };
  tokenCache.set(cacheKey, data);
  return data;
}

async function getServerInfo(streamKey) {
  const cached = serverCache.get(streamKey);
  if (cached && Date.now() - cached.ts < SERVER_TTL_MS) return cached.data;
  const res = await fetchWithTimeout(`${ORIGIN}/get-stream-key/${encodeURIComponent(streamKey)}`, {
    referer: `${ORIGIN}/`,
    timeout: 7000,
  });
  if (!res.ok) throw new Error(`stream-key HTTP ${res.status}`);
  const data = await res.json();
  serverCache.set(streamKey, { ts: Date.now(), data });
  return data;
}

async function playlistFor(streamKey, quality, variants, serverName, timeout = 7000) {
  // Prova il variant principale e poi i mirror (suffissi 2..5).
  let esisteMaNonAttivo = false;
  for (const suffix of ['', '2', '3', '4', '5']) {
    const variant = `${streamKey}${quality}${suffix}`;
    const token = variants[variant];
    if (!token) continue;
    try {
      const res = await fetchWithTimeout(playlistUrl(serverName, variant, token), {
        referer: `${ORIGIN}/`,
        timeout,
      });
      if (res.status === 403) {
        // Variant esistente ma non ancora attivo (o token scaduto): inutile
        // provare i mirror se già il principale risponde 403.
        esisteMaNonAttivo = true;
        if (suffix === '') break;
        continue;
      }
      if (!res.ok) continue;
      const text = await res.text();
      if (!text.includes('#EXTM3U')) continue;
      const { playlist, segmenti } = rewritePlaylist(text);
      if (segmenti > 0) return { playlist, segmenti, variant };
    } catch {
      /* prova il prossimo mirror */
    }
  }
  return esisteMaNonAttivo ? { nonAttivo: true } : null;
}

/**
 * Qualità realmente disponibili per uno stream. StreamFree elenca tutte le
 * qualità nella mappa token, ma il CDN serve solo quelle esistenti (le altre
 * rispondono 404). Teniamo quelle con playlist attiva o che esistono ma non
 * sono ancora partite (403). Cache breve per non ripetere i probe.
 */
export async function getQualita(streamKey, { force = false } = {}) {
  if (!isStreamKey(streamKey)) return [];
  const cached = qualitaCache.get(streamKey);
  if (!force && cached && Date.now() - cached.ts < QUALITA_TTL_MS) return cached.qualita;

  const { variants } = await getTokenData(streamKey, '1080p');
  let serverName = 'origin';
  try {
    const info = await getServerInfo(streamKey);
    serverName = info.server_name || 'origin';
  } catch {
    /* usa il default */
  }

  const trovate = new Set();
  for (const v of Object.keys(variants)) {
    if (!v.startsWith(streamKey)) continue;
    const rest = v.slice(streamKey.length);
    const m = rest.match(/^(\d{3,4}p)/);
    if (m && QUALITA_RE.test(m[1])) trovate.add(m[1]);
  }
  const candidate = QUALITA_ORDINE.filter((q) => trovate.has(q));

  const esiti = await Promise.all(
    candidate.map(async (q) => {
      const esito = await playlistFor(streamKey, q, variants, serverName, 6500);
      return { q, ok: Boolean(esito && (esito.segmenti || esito.nonAttivo)) };
    })
  );
  const qualita = esiti.filter((e) => e.ok).map((e) => e.q);
  qualitaCache.set(streamKey, { ts: Date.now(), qualita });
  return qualita;
}

function playlistUrl(serverName, variant, token) {
  let dir = 'live';
  if (serverName === 'externalcdn') dir = 'live-externalcdn';
  else if (serverName && serverName !== 'origin') dir = 'live-cdn';
  const qs = new URLSearchParams({
    _t: token._t || '',
    _ta: token._ta || '',
    _e: String(token._e ?? ''),
    _s: token._s || '',
    _sa: token._sa || '',
  });
  return `${ORIGIN}/${dir}/${variant}/index.m3u8?${qs.toString()}`;
}

/**
 * Riscrive la playlist: ogni segmento diventa il nostro proxy same-origin.
 * Preferisce il frammento `#sf=` (MPEG-TS diretto sul CDN strmfree.st) agli
 * URL TikTok, che incapsulano lo stesso segmento in un contenitore WebP.
 */
export function rewritePlaylist(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let segmenti = 0;
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith('#')) {
      out.push(t);
      continue;
    }
    let target = t;
    const hashIdx = t.indexOf('#sf=');
    if (hashIdx !== -1) {
      try {
        target = decodeURIComponent(t.slice(hashIdx + 4));
      } catch {
        target = t.slice(0, hashIdx);
      }
    }
    let abs;
    try {
      abs = new URL(target, `${ORIGIN}/`).toString();
    } catch {
      abs = null;
    }
    if (!abs || !isAllowedSegmentUrl(abs)) {
      // Segmento non proxabile: lo teniamo così com'è (hls.js proverà a caricarlo).
      out.push(t);
      continue;
    }
    out.push(`/api/watch/seg?u=${encodeURIComponent(abs)}`);
    segmenti++;
  }
  return { playlist: `${out.join('\n')}\n`, segmenti };
}

export function isAllowedSegmentUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    return u.hostname === 'strmfree.st' || u.hostname.endsWith('.strmfree.st');
  } catch {
    return false;
  }
}

/**
 * Restituisce la playlist riscritta per (streamKey, qualità), oppure null se
 * lo stream non è ancora attivo (l'upstream risponde 403 / playlist vuota).
 */
export async function resolvePlaylist(streamKey, quality) {
  if (!isStreamKey(streamKey) || !isQuality(quality)) return null;

  let info;
  try {
    info = await getServerInfo(streamKey);
  } catch {
    return null;
  }
  if (info.is_external && info.external_url) return { esterna: true };

  const serverName = info.server_name || 'origin';
  const withRefresh = async () => {
    let data;
    try {
      // Ogni qualità ha la propria pagina embed con i token dedicati.
      data = await getTokenData(streamKey, quality);
    } catch {
      data = await getTokenData(streamKey, '1080p');
    }
    const out = await playlistFor(streamKey, quality, data.variants, serverName, 7000);
    return out && out.segmenti ? out : null;
  };

  let out = null;
  try {
    out = await withRefresh();
    if (!out) {
      // Il token può essere scaduto: lo rinfreschiamo una sola volta.
      tokenCache.delete(`${streamKey}|${quality}`);
      tokenCache.delete(`${streamKey}|1080p`);
      out = await withRefresh();
    }
  } catch {
    out = null;
  }
  return out;
}

/** Proxy di un segmento MPEG-TS dal CDN strmfree.st (streaming, nessun buffering in RAM). */
export async function proxySegment(url, res) {
  if (!isAllowedSegmentUrl(url)) {
    res.status(400).json({ errore: 'URL segmento non consentito' });
    return;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  let upstream;
  try {
    upstream = await fetch(url, {
      headers: { 'User-Agent': UA, Referer: `${ORIGIN}/`, Accept: '*/*' },
      signal: ctrl.signal,
    });
  } catch {
    clearTimeout(timer);
    res.status(502).json({ errore: 'CDN non raggiungibile' });
    return;
  }
  clearTimeout(timer);
  if (!upstream.ok || !upstream.body) {
    res.status(502).json({ errore: `CDN HTTP ${upstream.status}` });
    return;
  }
  res.status(200);
  res.set('Content-Type', upstream.headers.get('content-type') || 'video/mp2t');
  const len = upstream.headers.get('content-length');
  if (len) res.set('Content-Length', len);
  res.set('Cache-Control', 'no-store');
  const stream = Readable.fromWeb(upstream.body);
  stream.on('error', () => res.destroy());
  res.on('close', () => {
    if (!stream.destroyed) stream.destroy();
  });
  stream.pipe(res);
}
