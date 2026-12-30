import express from 'express';
import compression from 'compression';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { router as competizioniRouter } from './routes/competitions.js';
import { router as partiteRouter } from './routes/matches.js';
import { sincronizza } from './services/footballData.js';
import {
  EMPTY_PLAYLIST,
  proxySegment,
  resolvePlaylist,
  isStreamKey,
  isQuality,
} from './services/streamFree.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');

// Policy stretta: nessun iframe, nessun oggetto, nessuno script di terze parti.
// Il player (hls.js self-hosted) parla solo con il nostro stesso origin.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "child-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json());

  // Sicurezza + CORS aperto per le API + log delle richieste
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'SAMEORIGIN',
    });
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    const inicio = Date.now();
    res.on('finish', () => {
      const reqPath = req.originalUrl.length > 110 ? req.originalUrl.slice(0, 110) + '…' : req.originalUrl;
      console.log(`${req.method} ${reqPath} -> ${res.statusCode} (${Date.now() - inicio}ms)`);
    });
    next();
  });

  // Compressione gzip per HTML/CSS/JS/JSON (i segmenti video non si toccano)
  app.use(
    compression({
      threshold: 1024,
      filter: (req, res) => {
        if (req.path.startsWith('/api/watch')) return false;
        return compression.filter(req, res);
      },
    })
  );

  // Web app statica
  app.use(express.static(publicDir));

  app.get('/health', (req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Sincronizzazione manuale da football-data.org (richiede FOOTBALL_DATA_KEY)
  app.post('/api/sync', async (req, res, next) => {
    try {
      const ris = await sincronizza();
      res.json(ris);
    } catch (e) {
      next(e);
    }
  });

  // ---------------------------------------------------------------------
  // Player HLS pulito (StreamFree): playlist e segmenti via stesso origin.
  // Nessun iframe, nessuna pagina embed, nessuna pubblicità.
  // ---------------------------------------------------------------------
  app.get('/api/watch/seg', async (req, res) => {
    try {
      await proxySegment(String(req.query.u || ''), res);
    } catch (e) {
      if (!res.headersSent) res.status(502).json({ errore: e.message });
      else res.destroy();
    }
  });

  app.get('/api/watch/:key/:quality/status', async (req, res) => {
    const { key, quality } = req.params;
    if (!isStreamKey(key) || !isQuality(quality)) {
      return res.status(400).json({ errore: 'Parametri stream non validi' });
    }
    res.set('Cache-Control', 'no-store');
    try {
      const out = await resolvePlaylist(key, quality);
      res.json({ attivo: Boolean(out && out.segmenti), qualita: quality });
    } catch {
      res.json({ attivo: false, qualita: quality });
    }
  });

  app.get('/api/watch/:key/:quality/index.m3u8', async (req, res) => {
    const { key, quality } = req.params;
    if (!isStreamKey(key) || !isQuality(quality)) {
      return res.status(400).json({ errore: 'Parametri stream non validi' });
    }
    res.set('Content-Type', 'application/vnd.apple.mpegurl');
    res.set('Cache-Control', 'no-store');
    try {
      const out = await resolvePlaylist(key, quality);
      if (!out || out.esterna) return res.send(EMPTY_PLAYLIST);
      res.send(out.playlist);
    } catch (e) {
      console.error('watch playlist:', e.message);
      res.send(EMPTY_PLAYLIST);
    }
  });

  app.use('/api/competizioni', competizioniRouter);
  app.use('/api/partite', partiteRouter);

  // 404 per l'API + fallback SPA per il frontend
  app.use((req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({
        errore: 'Endpoint non trovato',
        endpoints: [
          'GET /health',
          'GET /api/competizioni',
          'GET /api/partite?competizione=&da=&a=&stato=&q=&limit=',
          'GET /api/partite/:id',
          'GET /api/partite/:id/stream',
          'GET /api/watch/:key/:quality/index.m3u8',
          'POST /api/sync',
        ],
      });
    }
    res.sendFile(join(publicDir, 'index.html'));
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(err.status || 500).json({ errore: err.message || 'Errore interno' });
  });

  return app;
}
