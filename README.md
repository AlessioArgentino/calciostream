# CalcioStream ⚽

Web app + API per guardare **gratis** le partite di calcio in italiano: Serie A,
Champions League, Europa League, Conference League, Coppa Italia, Supercoppa
Italiana e i principali campionati europei (Premier League, La Liga, Bundesliga,
Ligue 1, Eredivisie, Liga Portugal).

**Nessun pop-up. Nessun redirect. Nessun iframe pubblicitario.** Il player è
interamente nostro (`<video>` + hls.js) e riproduce i flussi HLS attraverso un
proxy same-origin gestito da Express.

- **Stack**: Node.js 20+ · Express · ESM · fetch nativo · hls.js (self-hosted)
- **Dipendenze npm**: `express` + `compression` (gzip)
- **Frontend**: vanilla JS (zero framework), SPA con History API
- **Stream**: StreamFree (HLS pulito via proxy) + Calcio.ga IT + fonti manuali

---

## Avvio rapido

```bash
npm install
npm start          # http://localhost:3000  (oppure: npm run dev)
```

La porta si cambia con `PORT` (default `3000`). L'app ascolta su `0.0.0.0`, quindi
è pronta per container e hosting cloud.

---

## Perché è "senza pop-up"

Gli embed di terze parti (StreamFree) sono pagine HTML cariche di script
pubblicitari: popunder `aclib.runPop`, analytics, overlay, frame verso siti
esterni. Invece di incorporarli in un `<iframe>`, CalcioStream:

1. risolve lato server il **flusso HLS diretto** (`src/services/streamFree.js`):
   legge il token dalla pagina embed, chiede il server al CDN e riscrive la
   playlist;
2. **proxy-a playlist e segmenti MPEG-TS** dallo stesso origin
   (`/api/watch/:key/:quality/index.m3u8` e `/api/watch/seg?u=…`), con
   whitelist dei soli host `*.strmfree.st` (niente open proxy / SSRF);
3. riproduce con **hls.js locale** in un `<video>` nostro, con controlli custom
   (play/pausa, volume, qualità, LIVE, PiP, schermo intero, scorciatoie tastiera);
4. blocca a livello di browser qualsiasi frame o script esterno tramite
   **Content-Security-Policy**: `frame-src 'none'`, `object-src 'none'`,
   `script-src 'self'`, `connect-src 'self'`. Niente Google Analytics, niente
   font esterni oltre a Google Fonts (solo CSS), niente pubblicità.
5. nessun `window.open`, nessun `alert`, nessun redirect: il link a una partita è
   una vera URL (`/partita/:id`) navigabile e condivisibile.

Bonus: il player aspetta in autonomia l'inizio della diretta ("In attesa della
diretta") e si collega da solo appena lo stream parte, senza ricaricare la pagina.

---

## Come funziona

```
Browser ──▶ CalcioStream (Express, stesso origin)
              │
              ├─ /                      SPA CalcioStream (home + watch view)
              ├─ /api/partite/:id/stream  fonti disponibili (HLS pulito)
              ├─ /api/watch/:key/:quality/status      stream attivo? sì/no
              ├─ /api/watch/:key/:quality/index.m3u8  playlist riscritta
              └─ /api/watch/seg?u=…     proxy segmenti MPEG-TS (streaming)
                          │
                          ▼
                  strmfree.st / cdn1.strmfree.st
```

### Ricerca degli stream (`src/services/streamFinder.js`)

1. **Fonti manuali** — `src/data/stream-sources.json` → `manual.perPartita` /
   `manual.perCompetizione` (link diretti `.m3u8` o embed, per usi personalizzati).
2. **StreamFree — fonte primaria** — API pubblica senza chiavi
   (`https://strmfree.pk/api/v1/streams?category=soccer`): match per squadre +
   orario (tollera casa/trasferta invertite), poi `getQualita()` verifica quali
   qualità esistono davvero (di solito `1080p`).
3. **Calcio.ga IT — fonte secondaria** — HTML statico, usata per orari e
   pagine partita.
4. **Sync opzionale** — con `FOOTBALL_DATA_KEY` (gratuita su
   football-data.org) calendari e risultati di Serie A / Champions / Europa
   League si aggiornano all'avvio e ogni 6 ore (`POST /api/sync`).

### Player (`public/app.js`)

- prima del caricamento chiama `/status`: se lo stream non è attivo mostra
  "In attesa della diretta" e riprova ogni 3,5 s;
- quando attivo crea `Hls` (hls.js 1.7.5, servito da `/vendor/hls.min.js`) e
  riproduce; se il browser blocca l'autoplay con audio, parte muto e mostra
  "Attiva audio";
- su Safari/iOS usa l'HLS nativo del `<video>`;
- cambio qualità (se disponibile), pausa/play, mute/volume (persistiti in
  localStorage), LIVE, PiP, fullscreen, tastiera (`Spazio`/`K`, `M`, `F`, frecce);
- cleanup completo su cambio pagina: nessuna richiesta residua.

---

## Endpoint

| Metodo | Endpoint | Descrizione |
|---|---|---|
| GET | `/` | Web app CalcioStream |
| GET | `/partita/:id` | Watch view (SPA, link condivisibile) |
| GET | `/health` | Health check (`{ ok: true }`) |
| GET | `/api/competizioni` | Elenco competizioni con numero partite |
| GET | `/api/partite` | Elenco partite con filtri |
| GET | `/api/partite/:id` | Dettaglio partita |
| GET | `/api/partite/:id/stream` | Fonti streaming (HLS pulito) |
| GET | `/api/watch/:key/:quality/status` | `{ attivo: true/false }` |
| GET | `/api/watch/:key/:quality/index.m3u8` | Playlist HLS riscritta (segmenti via proxy) |
| GET | `/api/watch/seg?u=…` | Proxy segmento MPEG-TS (host `*.strmfree.st`) |
| POST | `/api/sync` | Sync da football-data.org (richiede `FOOTBALL_DATA_KEY`) |

### Filtri di `/api/partite`

- `competizione` — `serie-a`, `champions-league`, `europa-league`,
  `conference-league`, `coppa-italia`, `supercoppa-italiana`, `premier-league`,
  `laliga`, `bundesliga`, `ligue-1`, `eredivisie`, `liga-portugal`
- `da` / `a` — intervallo date `YYYY-MM-DD`
- `stato` — `scheduled`, `live`, `finished`
- `q` — ricerca squadra
- `limit` — max risultati (1–200)

```bash
curl "http://localhost:3000/api/partite?competizione=premier-league&stato=live"
curl "http://localhost:3000/api/partite/pl-fulham-vs-arsenal-2026-12-30/stream"
```

---

## Deploy online

Il progetto è pronto per qualsiasi piattaforma Node o container. File inclusi:
`Dockerfile`, `render.yaml`, `Procfile`, `.github/workflows/ci.yml`.

### Render (consigliato, gratis, collegato a GitHub)

1. Pubblica il repo su GitHub (vedi sotto).
2. Su [render.com](https://render.com): **New → Blueprint** → scegli il repo.
   Render legge `render.yaml` e crea il servizio `calciostream` (piano free,
   health check `/health`, deploy automatico a ogni push).
3. In alternativa manuale: **New → Web Service** → build `npm ci --omit=dev`,
   start `npm start`.

> Nota piano free Render: il servizio va in sleep dopo 15 min senza traffico e
> riparte alla prima richiesta (qualche secondo).

### Railway

[railway.app](https://railway.app) → **New Project → Deploy from GitHub repo**:
Railway rileva il `Dockerfile` (o Nixpacks) e imposta `PORT` da solo.

### Fly.io

```bash
fly launch --now        # usa il Dockerfile e crea fly.toml
fly status
```

### Docker / VPS

```bash
docker build -t calciostream .
docker run -d --name calciostream -p 3000:3000 -e PORT=3000 calciostream
```

Su un VPS con Nginx/Caddy davanti: fai il reverse proxy verso
`http://127.0.0.1:3000` (Caddy gestisce HTTPS in automatico). Il proxy dei
segmenti funziona anche dietro HTTPS perché il browser parla solo con il tuo
dominio. Apri la porta 80/443, non la 3000.

### GitHub

```bash
git init
git add .
git commit -m "CalcioStream: web app + player HLS senza pop-up"
gh repo create calciostream --public --source=. --remote=origin --push
```

Il workflow `.github/workflows/ci.yml` esegue a ogni push: controllo sintassi,
avvio server e smoke test degli endpoint principali.

---

## Configurazione

Copia `.env.example` in `.env` (o imposta le variabili dalla dashboard):

| Variabile | Default | Descrizione |
|---|---|---|
| `PORT` | `3000` | Porta HTTP |
| `HOST` | `0.0.0.0` | Interfaccia di ascolto |
| `FOOTBALL_DATA_KEY` | — | Chiave gratuita football-data.org per la sync |

---

## Struttura

```
.
├── public/
│   ├── index.html          shell SPA (header, main, footer, toast)
│   ├── styles.css          design system "stadium night" (dark, responsive)
│   ├── app.js              router SPA + home + watch view + player HLS custom
│   ├── favicon.svg
│   └── vendor/hls.min.js   hls.js 1.7.5 self-hosted
├── src/
│   ├── server.js           avvio HTTP (0.0.0.0, graceful shutdown)
│   ├── app.js              express: sicurezza/CSP, static, API, proxy HLS
│   ├── routes/             endpoint competizioni e partite
│   ├── services/
│   │   ├── store.js        dati in memoria (seed JSON + sync)
│   │   ├── footballData.js sync football-data.org
│   │   ├── streamFinder.js fonti stream: manual + StreamFree + Calcio.ga
│   │   └── streamFree.js   risoluzione HLS pulita + proxy playlist/segmenti
│   └── data/
│       ├── competizioni.json
│       ├── matches.json    partite reali stagione 2026/27
│       └── stream-sources.json
├── Dockerfile
├── render.yaml
├── Procfile
├── .github/workflows/ci.yml
└── README.md
```

---

## Note e limiti

- Gli stream gratuiti esistono solo **mentre la partita è in diretta** (o poco
  prima): per le partite di calendario la pagina mostra "Stream non ancora
  disponibile" e si attiva automaticamente quando la diretta parte.
- StreamFree al momento copre i match del giorno (soprattutto Premier League);
  Serie A e coppe compariranno quando il calendario si avvicina.
- I segmenti passano dal tuo server (circa 8–10 Mbps per spettatore a 1080p):
  per un uso pubblico su hosting gratuito tieni conto della banda.
- I dati delle partite sono reali (stagione 2026/27) ma i risultati/orari delle
  partite future vanno sempre verificati; il campo `note` segnala quelli da
  confermare.
- Progetto a scopo dimostrativo/didattico: l'utente è responsabile dell'uso dei
  contenuti e del rispetto delle leggi sul diritto d'autore nel proprio Paese.
