import { upsertSincronizzate } from './store.js';

const API_BASE = 'https://api.football-data.org/v4';

// Codici internal -> codici football-data.org (piano gratuito)
const MAPPA = {
  'serie-a': 'SA',
  'champions-league': 'CL',
  'europa-league': 'EL',
};

function mappaStato(status) {
  if (status === 'FINISHED') return 'finished';
  if (status === 'IN_PLAY' || status === 'PAUSED') return 'live';
  return 'scheduled';
}

function mapPartita(m, codiceInternal) {
  if (!m.homeTeam || !m.awayTeam) return null;
  const score = m.score || {};
  const full = score.fullTime || {};
  return {
    id: `fd-${m.id}`,
    competizione: codiceInternal,
    fase: m.stage || null,
    casa: m.homeTeam.name,
    trasferta: m.awayTeam.name,
    data: (m.utcDate || '').slice(0, 10),
    kickoff: m.utcDate || null,
    stato: mappaStato(m.status),
    risultato:
      full.home != null && full.away != null
        ? { casa: full.home, trasferta: full.away }
        : null,
    tv: null,
    note: 'Sincronizzata da football-data.org',
    fonte: 'football-data.org',
  };
}

export async function sincronizza() {
  const key = process.env.FOOTBALL_DATA_KEY;
  if (!key) return { abilitato: false, esiti: [] };

  const esiti = [];
  for (const [codice, fdCode] of Object.entries(MAPPA)) {
    try {
      const res = await fetch(`${API_BASE}/competitions/${fdCode}/matches`, {
        headers: { 'X-Auth-Token': key },
      });
      if (!res.ok) {
        esiti.push({ competizione: codice, ok: false, errore: `HTTP ${res.status}` });
        continue;
      }
      const data = await res.json();
      const partite = (data.matches || []).map((m) => mapPartita(m, codice)).filter(Boolean);
      upsertSincronizzate(partite);
      esiti.push({ competizione: codice, ok: true, partite: partite.length });
    } catch (e) {
      esiti.push({ competizione: codice, ok: false, errore: e.message });
    }
  }
  return { abilitato: true, esiti };
}
