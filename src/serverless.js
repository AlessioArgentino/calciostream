// API portabile (Web Fetch API): usata dal server Express locale e dalle
// funzioni serverless di Vercel, Netlify e Cloudflare Workers.
//
// Le risposte sono minuscole (JSON + playlist da ~1-2 KB): i segmenti video
// vengono scaricati dal browser direttamente dal CDN (CORS aperto), quindi
// l'hosting gratuito non deve trasportare il traffico video.

import {
  getCompetizioni,
  getPartite,
  getPartita,
  conteggioPerCompetizione,
} from './services/store.js';
import { getStreams } from './services/streamFinder.js';
import { resolvePlaylist, isStreamKey, isQuality, EMPTY_PLAYLIST } from './services/streamFree.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  ...CORS,
};

const M3U8_HEADERS = {
  'Content-Type': 'application/vnd.apple.mpegurl',
  'Cache-Control': 'no-store',
  ...CORS,
};

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATI = ['scheduled', 'live', 'finished'];

const ENDPOINTS = [
  'GET /health',
  'GET /api/competizioni',
  'GET /api/partite?competizione=&da=&a=&stato=&q=&limit=',
  'GET /api/partite/:id',
  'GET /api/partite/:id/stream',
  'GET /api/watch/:key/:quality/status',
  'GET /api/watch/:key/:quality/index.m3u8',
];

function parseFiltri(q) {
  const filtre = {};
  const competizione = q.get('competizione');
  if (competizione) {
    const codes = getCompetizioni().map((c) => c.code);
    if (!codes.includes(competizione)) {
      return { errore: `Competizione non valida: "${competizione}"`, valide: codes };
    }
    filtre.competizione = competizione;
  }
  const da = q.get('da');
  if (da && !DATA_RE.test(da)) return { errore: 'Parametro "da" non valido, usa il formato YYYY-MM-DD' };
  if (da) filtre.da = da;
  const a = q.get('a');
  if (a && !DATA_RE.test(a)) return { errore: 'Parametro "a" non valido, usa il formato YYYY-MM-DD' };
  if (a) filtre.a = a;
  const stato = q.get('stato');
  if (stato && !STATI.includes(stato)) return { errore: `Stato non valido: "${stato}"`, valide: STATI };
  if (stato) filtre.stato = stato;
  const testo = q.get('q');
  if (testo) filtre.q = testo;
  const limit = q.get('limit');
  if (limit) {
    const n = Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 200) return { errore: 'Parametro "limit" non valido (1-200)' };
    filtre.limit = n;
  }
  return { filtre };
}

export async function handleFetch(request) {
  const url = new URL(request.url);
  const rawPath = url.pathname.replace(/\/+$/, '') || '/';

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json({ errore: 'Metodo non consentito' }, 405);
  }

  try {
    if (rawPath === '/health') {
      return json({ ok: true, timestamp: new Date().toISOString() });
    }

    if (rawPath === '/api/competizioni') {
      const conteggio = conteggioPerCompetizione();
      const competizioni = getCompetizioni().map((c) => ({
        ...c,
        partiteCaricate: conteggio[c.code] || 0,
      }));
      return json({ competizioni });
    }

    if (rawPath === '/api/partite') {
      const parsed = parseFiltri(url.searchParams);
      if (parsed.errore) return json(parsed, 400);
      const partite = getPartite(parsed.filtre);
      return json({ totale: partite.length, partite });
    }

    let m = rawPath.match(/^\/api\/partite\/([^/]+)\/stream$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const partita = getPartita(id);
      if (!partita) return json({ errore: `Partita non trovata: "${id}"` }, 404);
      const fonti = await getStreams(partita);
      return json({
        partita: {
          id: partita.id,
          casa: partita.casa,
          trasferta: partita.trasferta,
          competizione: partita.competizione,
          kickoff: partita.kickoff,
        },
        fonti,
      });
    }

    m = rawPath.match(/^\/api\/partite\/([^/]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const partita = getPartita(id);
      if (!partita) return json({ errore: `Partita non trovata: "${id}"` }, 404);
      return json(partita);
    }

    m = rawPath.match(/^\/api\/watch\/([^/]+)\/([^/]+)\/status$/);
    if (m) {
      const key = decodeURIComponent(m[1]);
      const quality = decodeURIComponent(m[2]);
      if (!isStreamKey(key) || !isQuality(quality)) {
        return json({ errore: 'Parametri stream non validi' }, 400);
      }
      let out = null;
      try {
        out = await resolvePlaylist(key, quality);
      } catch {
        out = null;
      }
      return json({ attivo: Boolean(out && out.segmenti), qualita: quality });
    }

    m = rawPath.match(/^\/api\/watch\/([^/]+)\/([^/]+)\/index\.m3u8$/);
    if (m) {
      const key = decodeURIComponent(m[1]);
      const quality = decodeURIComponent(m[2]);
      if (!isStreamKey(key) || !isQuality(quality)) {
        return json({ errore: 'Parametri stream non validi' }, 400);
      }
      let out = null;
      try {
        out = await resolvePlaylist(key, quality);
      } catch {
        out = null;
      }
      // Playlist "live vuota" se lo stream non è ancora attivo (hls.js riprova).
      const body = out && !out.esterna ? out.playlist : EMPTY_PLAYLIST;
      return new Response(body, { status: 200, headers: M3U8_HEADERS });
    }

    return json({ errore: 'Endpoint non trovato', endpoints: ENDPOINTS }, 404);
  } catch (e) {
    return json({ errore: e?.message || 'Errore interno' }, 500);
  }
}
