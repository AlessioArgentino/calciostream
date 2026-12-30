// Cloudflare Workers (piano free) — API + asset statici.
// Deploy:  npx wrangler deploy
//
// Solo /api/* e /health arrivano al worker (risposte da 1-2 KB: JSON + playlist).
// I file statici (public/) sono serviti da Cloudflare; i segmenti video vanno
// dal browser direttamente al CDN StreamFree (nessun traffico video su CF).

import { handleFetch } from './src/serverless.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health' || url.pathname.startsWith('/api/')) {
      return handleFetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
