import { Router } from 'express';
import { getPartite, getPartita, getCompetizioni } from '../services/store.js';
import { getStreams } from '../services/streamFinder.js';

export const router = Router();

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATI = ['scheduled', 'live', 'finished'];

router.get('/', (req, res) => {
  const { competizione, da, a, stato, q, limit } = req.query;
  const filtre = {};

  if (competizione) {
    const codes = getCompetizioni().map((c) => c.code);
    if (!codes.includes(competizione)) {
      return res.status(400).json({
        errore: `Competizione non valida: "${competizione}"`,
        valide: codes,
      });
    }
    filtre.competizione = competizione;
  }
  if (da && !DATA_RE.test(da)) {
    return res.status(400).json({ errore: 'Parametro "da" non valido, usa il formato YYYY-MM-DD' });
  }
  if (da) filtre.da = da;
  if (a && !DATA_RE.test(a)) {
    return res.status(400).json({ errore: 'Parametro "a" non valido, usa il formato YYYY-MM-DD' });
  }
  if (a) filtre.a = a;
  if (stato && !STATI.includes(stato)) {
    return res.status(400).json({
      errore: `Stato non valido: "${stato}"`,
      valide: STATI,
    });
  }
  if (stato) filtre.stato = stato;
  if (q) filtre.q = String(q);
  if (limit) {
    const n = Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 200) {
      return res.status(400).json({ errore: 'Parametro "limit" non valido (1-200)' });
    }
    filtre.limit = n;
  }

  const partite = getPartite(filtre);
  res.json({ totale: partite.length, partite });
});

router.get('/:id', (req, res) => {
  const partita = getPartita(req.params.id);
  if (!partita) {
    return res.status(404).json({ errore: `Partita non trovata: "${req.params.id}"` });
  }
  res.json(partita);
});

router.get('/:id/stream', async (req, res, next) => {
  try {
    const partita = getPartita(req.params.id);
    if (!partita) {
      return res.status(404).json({ errore: `Partita non trovata: "${req.params.id}"` });
    }
    const fonti = await getStreams(partita);
    res.json({
      partita: {
        id: partita.id,
        casa: partita.casa,
        trasferta: partita.trasferta,
        competizione: partita.competizione,
        kickoff: partita.kickoff,
      },
      fonti,
    });
  } catch (e) {
    next(e);
  }
});
