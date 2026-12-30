// Genera i dati statici usati dal frontend e dalle piattaforme statiche
// (Vercel / Netlify / Cloudflare Pages): public/data/partite.json e
// public/data/competizioni.json.
//
// Uso: npm run build:data   (o automaticamente con `npm start` e in build)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const leggi = (f) => JSON.parse(readFileSync(join(root, 'src', 'data', f), 'utf8'));

const competizioni = leggi('competizioni.json');
const partite = leggi('matches.json');

const dataDi = (p) => p.data || (p.kickoff ? p.kickoff.slice(0, 10) : '');
const ordinate = [...partite].sort((a, b) => {
  const ka = a.kickoff || `${dataDi(a)}T00:00`;
  const kb = b.kickoff || `${dataDi(b)}T00:00`;
  return ka < kb ? -1 : ka > kb ? 1 : 0;
});

const conteggio = {};
for (const p of ordinate) conteggio[p.competizione] = (conteggio[p.competizione] || 0) + 1;

const outDir = join(root, 'public', 'data');
mkdirSync(outDir, { recursive: true });

writeFileSync(
  join(outDir, 'competizioni.json'),
  JSON.stringify({
    competizioni: competizioni.map((c) => ({ ...c, partiteCaricate: conteggio[c.code] || 0 })),
  })
);
writeFileSync(
  join(outDir, 'partite.json'),
  JSON.stringify({ totale: ordinate.length, partite: ordinate })
);

console.log(`Dati statici generati: ${ordinate.length} partite, ${competizioni.length} competizioni -> public/data/`);
