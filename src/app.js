import express from 'express';
import compression from 'compression';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { sincronizza } from './services/footballData.js';
import { handleFetch } from './serverless.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');

// Policy stretta: nessun iframe, nessun oggetto, nessuno script di terze parti.
// Il player (hls.js self-hosted) parla con il nostro origin per API/playlist e
// scarica i segmenti direttamente dal CDN StreamFree (CORS aperto).
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' https://strmfree.st https://*.strmfree.st https://*.tiktok.com",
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

  // Compressione gzip per HTML/CSS/JS/JSON/playlist (i pochi KB di risposta)
  app.use(compression({ threshold: 1024 }));

  // Web app statica (include /data/*.json generati da scripts/build-data.mjs)
  app.use(express.static(publicDir));

  // Sincronizzazione manuale da football-data.org (solo self-hosting, richiede FOOTBALL_DATA_KEY)
  app.post('/api/sync', async (req, res, next) => {
    try {
      const ris = await sincronizza();
      res.json(ris);
    } catch (e) {
      next(e);
    }
  });

  // ---------------------------------------------------------------------
  // API: stessa logica portabile usata dalle funzioni serverless
  // (Vercel / Netlify / Cloudflare Workers). Nessun video passa di qui:
  // il server risolve solo token + playlist (1-2 KB); i segmenti MPEG-TS
  // vengono scaricati dal browser direttamente dal CDN StreamFree.
  // ---------------------------------------------------------------------
  app.use(async (req, res, next) => {
    const isApi = req.path === '/health' || req.path.startsWith('/api/');
    if (!isApi) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') return next();
    try {
      const url = new URL(req.originalUrl, `http://${req.headers.host || 'localhost'}`);
      const request = new Request(url, { method: req.method, headers: req.headers });
      const response = await handleFetch(request);
      res.status(response.status);
      response.headers.forEach((value, key) => res.setHeader(key, value));
      if (req.method === 'HEAD' || response.status === 204) return res.end();
      res.send(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      next(e);
    }
  });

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
          'GET /api/watch/:key/:quality/status',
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
