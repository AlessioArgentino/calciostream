// Vercel Function (Node runtime) — unica funzione per /api/* e /health.
// vercel.json riscrive tutto su /api/index?__route=... e qui ricostruiamo
// l'URL originale per la Web Fetch API usata da src/serverless.js.
// Risposte minuscole (JSON + playlist ~1-2 KB): nessun video passa di qui.

import { handleFetch } from '../src/serverless.js';

export default async function handler(req, res) {
  try {
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
    const base = `${proto}://${host}`;

    const incoming = new URL(req.url, base);
    let targetPath = incoming.pathname;

    // La rewrite di vercel.json imposta __route (es. "partite/xxx/stream"
    // oppure "health") e conserva l'eventuale query string originale.
    const route = incoming.searchParams.get('__route');
    if (route !== null) {
      incoming.searchParams.delete('__route');
      targetPath = route === 'health' ? '/health' : `/api/${route.replace(/^\/+/, '')}`;
    }

    const qs = incoming.searchParams.toString();
    const url = `${base}${targetPath}${qs ? `?${qs}` : ''}`;

    const request = new Request(url, { method: req.method, headers: req.headers });
    const response = await handleFetch(request);

    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    if (req.method === 'HEAD' || response.status === 204) return res.end();
    const body = Buffer.from(await response.arrayBuffer());
    res.end(body);
  } catch (e) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ errore: e?.message || 'Errore interno' }));
  }
}
