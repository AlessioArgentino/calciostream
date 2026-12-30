import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getQualita, QUALITA_ORDINE } from './streamFree.js';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');

const cacheSite = new Map(); // siteId -> { ts, dati }

function loadConfig() {
  return JSON.parse(readFileSync(join(dataDir, 'stream-sources.json'), 'utf8'));
}

async function fetchConTimeout(url, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        'Accept-Language': 'it;q=0.9,en;q=0.8',
      },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function estraiLink(html, escludi = []) {
  const hrefs = [...html.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
  const visti = new Set();
  const out = [];
  for (const h of hrefs) {
    if (visti.has(h)) continue;
    visti.add(h);
    try {
      const host = new URL(h).hostname;
      if (escludi.some((d) => host.endsWith(d))) continue;
    } catch {
      continue;
    }
    out.push(h);
  }
  return out;
}

function normalizzaManual(entrate) {
  return (entrate || []).map((e) =>
    typeof e === 'string' ? { tipo: 'manual', nome: 'Link manuale', url: e } : e
  );
}

// ---------- Sorgente "calcioga" (Calcio.ga IT, HTML statico) ----------

const norm = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const tokeni = (s) => norm(s).split(' ').filter((t) => t.length >= 3);

function squadreCorrispondono(a, b) {
  const A = norm(a);
  const B = norm(b);
  if (!A || !B) return false;
  if (A === B || A.includes(B) || B.includes(A)) return true;
  const ta = tokeni(a);
  const tb = tokeni(b);
  return ta.some((t) => tb.includes(t));
}

function parseCalcioga(html) {
  const re =
    /href="\/calcio\/([^"]+)"[^>]*class="match-card"[^>]*>[\s\S]*?data-utc="([^"]+)"[\s\S]*?team-name">([^<]+)[\s\S]*?team-name">([^<]+)</g;
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    out.push({ slug: m[1], utc: m[2], home: m[3].trim(), away: m[4].trim() });
  }
  return out;
}

async function parseSito(url, maxAge, cacheKey) {
  const cached = cacheSite.get(cacheKey);
  if (cached && Date.now() - cached.ts < maxAge) return cached.dat;
  const html = await fetchConTimeout(url);
  const dat = parseCalcioga(html);
  cacheSite.set(cacheKey, { ts: Date.now(), dat });
  return dat;
}

async function fontesCalcioga(partita, site, config, maxAge) {
  // Prima la pagina della lega (calendario completo), poi la homepage.
  const urls = [site.url];
  const legaUrl = config.legaUrls?.[partita.competizione];
  if (legaUrl) urls.unshift(legaUrl);

  for (const url of urls) {
    let partite;
    try {
      partite = await parseSito(url, maxAge, `${site.id}:${url}`);
    } catch {
      continue;
    }
    const trovata = partite.find(
      (p) => squadreCorrispondono(p.home, partita.casa) && squadreCorrispondono(p.away, partita.trasferta)
    );
    if (trovata) {
      return [
        {
          tipo: 'sito',
          nome: site.nome,
          url: `https://www.calcioga-it.com/calcio/${trovata.slug}`,
          nota: `Pagina della partita (${trovata.utc})`,
        },
      ];
    }
  }
  return [];
}

// ---------- Sorgente "streamfree" (StreamFree: embed HLS diretto, gratis, cross-domain) ----------

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

async function fetchStreamFreeStreams(url, maxAge) {
  const cached = cacheSite.get('streamfree');
  if (cached && Date.now() - cached.ts < maxAge) return cached.dat;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const streams = data.streams || [];
    cacheSite.set('streamfree', { ts: Date.now(), dat: streams });
    return streams;
  } finally {
    clearTimeout(timer);
  }
}

function teamName(t) {
  if (!t) return '';
  return typeof t === 'string' ? t : t.name || '';
}

function matchStreamFree(streams, partita) {
  let best = null;
  let bestDiff = Infinity;
  const kickMs = partita.kickoff ? Date.parse(partita.kickoff) : null;
  for (const s of streams) {
    const t1 = teamName(s.team1);
    const t2 = teamName(s.team2);
    const forward = squadreCorrispondono(t1, partita.casa) && squadreCorrispondono(t2, partita.trasferta);
    const reverse = squadreCorrispondono(t1, partita.trasferta) && squadreCorrispondono(t2, partita.casa);
    if (!forward && !reverse) continue;
    let diff = 0;
    if (kickMs && s.match_timestamp) diff = Math.abs(s.match_timestamp * 1000 - kickMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = s;
    }
  }
  return best;
}

async function fontiStreamFree(partita, site, maxAge) {
  let streams;
  try {
    streams = await fetchStreamFreeStreams(site.url, maxAge);
  } catch {
    return [];
  }
  const s = matchStreamFree(streams, partita);
  if (!s || !s.stream_key) return [];

  // Non esponiamo più l'embed (pagina piena di script pubblicitari): il player
  // del nostro sito riproduce l'HLS pulito passando dal proxy same-origin.
  let qualita = await getQualita(s.stream_key);
  if (!qualita.length) qualita = ['1080p', '720p', '540p'];
  const qualitaOrdinate = QUALITA_ORDINE.filter((q) => qualita.includes(q));
  const defaultQ = qualitaOrdinate.includes('1080p') ? '1080p' : qualitaOrdinate[0];

  return [
    {
      tipo: 'hls',
      nome: `StreamFree — ${s.name}`,
      url: `/api/watch/${s.stream_key}/${defaultQ}/index.m3u8`,
      chiave: s.stream_key,
      qualita: qualitaOrdinate,
      nota: `${s.league || 'Calcio'} · ${s.viewers || 0} spettatori · HLS pulito, senza pubblicità né pop-up`,
    },
  ];
}

// ---------- API principale ----------

export async function getStreams(partita) {
  const config = loadConfig();
  const fonti = [];
  const visti = new Set();

  const add = (f) => {
    if (!f || !f.url || visti.has(f.url)) return;
    visti.add(f.url);
    fonti.push(f);
  };

  // 1) Fonti manuali per singola partita
  for (const m of normalizzaManual(config.manual?.perPartita?.[partita.id])) add(m);

  // 2) Fonti manuali per competizione
  for (const m of normalizzaManual(config.manual?.perCompetizione?.[partita.competizione])) add(m);

  // 3) Sorgenti via scraping
  const maxAge = (config.cacheMinuti || 10) * 60 * 1000;
  const maxFonti = config.maxFontiPerPartita || 8;
  const q = `${partita.casa} ${partita.trasferta} ${partita.competizione} streaming`;

  for (const site of config.sites || []) {
    try {
      if (site.tipo === 'streamfree') {
        for (const f of await fontiStreamFree(partita, site, maxAge)) add(f);
        continue;
      }

      if (site.tipo === 'calcioga') {
        for (const f of await fontesCalcioga(partita, site, config, maxAge)) add(f);
        continue;
      }

      // scraping generico (statico o ricerca)
      let links;
      const cached = cacheSite.get(site.id);
      if (cached && Date.now() - cached.ts < maxAge) {
        links = cached.dat;
      } else {
        const url = site.url.replace('{q}', encodeURIComponent(q));
        const html = await fetchConTimeout(url);
        links = estraiLink(html, site.escludiDomini || []).slice(0, maxFonti);
        cacheSite.set(site.id, { ts: Date.now(), dat: links });
      }
      for (const link of links) {
        add({
          tipo: site.tipo === 'ricerca' ? 'risultato-di-ricerca' : 'sito',
          nome: site.nome,
          url: link,
        });
      }
    } catch (e) {
      add({ tipo: 'errore', nome: site.nome, url: site.url, nota: e.message });
    }
  }

  return fonti;
}
