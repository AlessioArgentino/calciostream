import { createApp } from './app.js';
import { sincronizza } from './services/footballData.js';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
const app = createApp();

const server = app.listen(port, host, () => {
  console.log(`CalcioStream in ascolto su http://localhost:${port}`);
  console.log('  GET  /                        web app (CalcioStream)');
  console.log('  GET  /api/competizioni');
  console.log('  GET  /api/partite');
  console.log('  GET  /api/partite/:id/stream');
  console.log('  GET  /api/watch/:key/:quality/index.m3u8');

  if (process.env.FOOTBALL_DATA_KEY) {
    console.log('FOOTBALL_DATA_KEY impostato: sincronizzazione da football-data.org...');
    sincronizza()
      .then((r) => console.log('Sync completata:', JSON.stringify(r.esiti)))
      .catch((e) => console.error('Sync fallita:', e.message));
    setInterval(() => {
      sincronizza().catch((e) => console.error('Sync periodica fallita:', e.message));
    }, 6 * 60 * 60 * 1000); // ogni 6 ore
  }
});

// chiusura pulita (Render / Fly / Railway / Docker)
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  });
}
