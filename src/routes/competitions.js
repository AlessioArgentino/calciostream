import { Router } from 'express';
import { getCompetizioni, conteggioPerCompetizione } from '../services/store.js';

export const router = Router();

router.get('/', (req, res) => {
  const conteggio = conteggioPerCompetizione();
  const competizioni = getCompetizioni().map((c) => ({
    ...c,
    partiteCaricate: conteggio[c.code] || 0,
  }));
  res.json({ competizioni });
});
