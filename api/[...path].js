// Vercel Function (Node runtime): tutte le richieste /api/* e /health.
// Adatta req/res di Node alla Web Fetch API usata da src/serverless.js.
// Risposte minuscole (JSON + playlist ~1-2 KB): nessun video passa di qui.

import { handleFetch } from '../src/serverless.js';

export default async function handler(req, res) {
  try {
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
    const url = new URL(req.url, `${proto}://${host}`);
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
