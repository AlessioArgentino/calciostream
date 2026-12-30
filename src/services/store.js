import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');

const competizioni = JSON.parse(readFileSync(join(dataDir, 'competizioni.json'), 'utf8'));
const partiteSeed = JSON.parse(readFileSync(join(dataDir, 'matches.json'), 'utf8'));

// Partite sincronizzate da football-data.org (se FOOTBALL_DATA_KEY è impostato)
const sincronizzate = new Map();

export function getCompetizioni() {
  return competizioni;
}

export function getCompetizione(code) {
  return competizioni.find((c) => c.code === code) || null;
}

function tutteLePartite() {
  // le partite sincronizzate sovrascrivono quelle seed con lo stesso id
  const map = new Map(partiteSeed.map((p) => [p.id, p]));
  for (const [id, p] of sincronizzate) map.set(id, p);
  return [...map.values()];
}

function dataDi(partita) {
  return partita.data || (partita.kickoff ? partita.kickoff.slice(0, 10) : '');
}

export function getPartite(filtre = {}) {
  let ris = tutteLePartite();

  if (filtre.competizione) {
    ris = ris.filter((p) => p.competizione === filtre.competizione);
  }
  if (filtre.stato) {
    ris = ris.filter((p) => p.stato === filtre.stato);
  }
  if (filtre.da) {
    ris = ris.filter((p) => dataDi(p) >= filtre.da);
  }
  if (filtre.a) {
    ris = ris.filter((p) => dataDi(p) <= filtre.a);
  }
  if (filtre.q) {
    const q = filtre.q.toLowerCase();
    ris = ris.filter(
      (p) =>
        p.casa.toLowerCase().includes(q) ||
        p.trasferta.toLowerCase().includes(q)
    );
  }

  ris.sort((a, b) => {
    const ka = a.kickoff || `${dataDi(a)}T00:00`;
    const kb = b.kickoff || `${dataDi(b)}T00:00`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });

  if (filtre.limit) ris = ris.slice(0, filtre.limit);
  return ris;
}

export function getPartita(id) {
  return tutteLePartite().find((p) => p.id === id) || null;
}

export function upsertSincronizzate(partite) {
  for (const p of partite) {
    if (p && p.id && p.competizione) sincronizzate.set(p.id, p);
  }
  return sincronizzate.size;
}

export function conteggioPerCompetizione() {
  const conteggio = {};
  for (const p of tutteLePartite()) {
    conteggio[p.competizione] = (conteggio[p.competizione] || 0) + 1;
  }
  return conteggio;
}
