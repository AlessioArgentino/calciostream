// Netlify Function (v2, Web Request/Response): tutte le richieste /api/* e /health.
// Risposte minuscole (JSON + playlist ~1-2 KB): nessun video passa di qui.

import { handleFetch } from '../../src/serverless.js';

export default async function handler(request) {
  return handleFetch(request);
}

export const config = { path: ['/api/*', '/health'] };
