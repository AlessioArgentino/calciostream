# CalcioStream ⚽

Web app + API per guardare **gratis** le partite di calcio in italiano: Serie A,
Champions League, Europa League, Conference League, Coppa Italia, Supercoppa
Italiana e i principali campionati europei (Premier League, La Liga, Bundesliga,
Ligue 1, Eredivisie, Liga Portugal).

**Nessun pop-up. Nessun redirect. Nessun iframe pubblicitario.** Il player è
interamente nostro (`<video>` + hls.js) e ora è **leggero**: il server risolve
solo token e playlist (1–2 KB), mentre i segmenti video vengono scaricati dal
browser **direttamente dal CDN**. Risultato: banda video zero sul tuo hosting →
funziona su **Vercel, Netlify, Cloudflare Workers, Render** e su qualsiasi
server Node o container, anche con i piani gratuiti.

- **Stack**: Node.js 20+ · Express · API portabile con Web Fetch (`Request`/`Response`) · ESM · hls.js self-hosted
- **Dipendenze npm**: `express` + `compression` (gzip)
- **Frontend**: vanilla JS (zero framework), SPA con History API
- **Stream**: StreamFree (playlist riscritta, segmenti diretti dal CDN TikTok + unwrap lato browser) + Calcio.ga IT + fonti manuali

---

## Avvio rapido

```bash
npm install
npm start          # http://localhost:3000  (oppure: npm run dev)
```

`npm start` rigenera prima i dati statici (`public/data/*.json`) e avvia il
server su `0.0.0.0` (porta `PORT`, default `3000`).

---

## Architettura leggera (per hosting gratuiti)

```
Browser (SPA CalcioStream)
  │
  ├── /, /partita/:id, /data/*.json, /vendor/hls.min.js   → file statici
  ├── /api/partite/:id/stream, /api/watch/.../index.m3u8  → funzione (1-2 KB)
  │        │
  │        ▼
  │   strmfree.st (token embed + get-stream-key + playlist)
  │
  └── segmenti MPEG-TS ───────────────────────────────▶ CDN TikTok (CORS aperto)
                                                          (nessun byte dal nostro server)
```

Cosa fa il server:
1. `streamFree.js` legge i token dalla pagina embed di StreamFree, chiede
   `get-stream-key` e scarica la playlist del flusso (pochi KB);
2. riscrive la playlist con gli **URL assoluti dei segmenti** e la restituisce
   (testo ~1–2 KB, con cache breve dei token);
3. verifica se lo stream è attivo (`/status`) e quali qualità esistono davvero.

Cosa fa il browser:
1. hls.js carica la playlist dal nostro origin;
2. scarica i segmenti **direttamente dal CDN TikTok** (`*.tiktok.com`, che
   risponde con `Access-Control-Allow-Origin` riflesso su qualsiasi origine);
3. quei segmenti sono MPEG-TS preceduti da un piccolo wrapper RIFF/WEBP (~42
   byte): il custom loader `CleanTsLoader` in `public/app.js` riconosce il sync
   byte TS (`0x47` ogni 188 byte), taglia il prefisso e passa l'MPEG-TS pulito a
   hls.js. Nessun video attraversa il nostro server.

**Perché conta**: prima passavano dal server ~8–10 Mbps per spettatore (≈4 GB
l'ora), ora passano solo ~1–2 KB di playlist ogni pochi secondi + asset statici
(cachati). Una sessione di visione consuma **pochi KB** di banda del tuo hosting.

---

## Perché è "senza pop-up"

Gli embed di terze parti (StreamFree) sono pagine HTML cariche di script
pubblicitari: popunder `aclib.runPop`, analytics, overlay, frame verso siti
esterni. CalcioStream non li usa: niente `<iframe>`, niente script di terzi.

1. Player **nostro** con hls.js locale e controlli custom (play/pausa, volume,
   qualità, LIVE, PiP, schermo intero, scorciatoie tastiera);
2. **Content-Security-Policy** stretta: `frame-src 'none'`, `object-src 'none'`,
   `script-src 'self'`, `connect-src 'self' https://strmfree.st https://*.strmfree.st https://*.tiktok.com`
   (solo gli host CDN necessari ai segmenti, niente pubblicità/analytics);
3. nessun `window.open`, nessun `alert`, nessun redirect: ogni partita ha una
   URL vera (`/partita/:id`) navigabile e condivisibile;
4. il player aspetta da solo l'inizio della diretta ("In attesa della diretta") e
   si collega appena lo stream parte, senza ricaricare la pagina.

---

## Come funziona

### Ricerca degli stream (`src/services/streamFinder.js`)

1. **Fonti manuali** — `src/data/stream-sources.json` → `manual.perPartita` /
   `manual.perCompetizione`.
2. **StreamFree — fonte primaria** — API pubblica senza chiavi
   (`https://strmfree.pk/api/v1/streams?category=soccer`): match per squadre +
   orario (tollera casa/trasferta invertite); `getQualita()` verifica quali
   qualità esistono davvero (di solito `1080p`).
3. **Calcio.ga IT — fonte secondaria** — HTML statico, per orari e pagine partita.
4. **Sync opzionale** — con `FOOTBALL_DATA_KEY` (gratuita su football-data.org)
   calendari e risultati si aggiornano all'avvio e ogni 6 ore (`POST /api/sync`).

### Player (`public/app.js`)

- prima del caricamento chiama `/status`: se lo stream non è attivo mostra
  "In attesa della diretta" e riprova ogni 3,5 s;
- quando attivo crea `Hls` (hls.js 1.7.5) con il custom loader `CleanTsLoader`
  (unwrap WebP → MPEG-TS) e riproduce; se l'autoplay con audio è bloccato parte
  muto e mostra "Attiva audio";
- richiede MSE / ManagedMediaSource: Chrome, Edge, Firefox, Safari 17+ e iOS
  17.1+ (su browser troppo vecchi mostra un messaggio chiaro);
- cambio qualità (se disponibile), pausa/play, mute/volume (persistiti in
  localStorage), LIVE, PiP, fullscreen, tastiera (`Spazio`/`K`, `M`, `F`, frecce);
- cleanup completo su cambio pagina: nessuna richiesta residua.

### Dati

- Le partite sono in `src/data/matches.json` (103 partite reali, stagione 2026/27).
- `npm run build:data` genera `public/data/partite.json` e
  `public/data/competizioni.json`: il frontend legge questi file statici per
  home/calendario (nessuna funzione server necessaria per l'elenco).
- Le API `/api/partite` e `/api/competizioni` restano disponibili per chi usa
  l'API direttamente.

---

## Endpoint

| Metodo | Endpoint | Descrizione |
|---|---|---|
| GET | `/` | Web app CalcioStream (statica) |
| GET | `/partita/:id` | Watch view (SPA, link condivisibile) |
| GET | `/data/partite.json`, `/data/competizioni.json` | Dati statici per il frontend |
| GET | `/health` | Health check (`{ ok: true }`) |
| GET | `/api/competizioni` | Elenco competizioni con numero partite |
| GET | `/api/partite` | Elenco partite con filtri |
| GET | `/api/partite/:id` | Dettaglio partita |
| GET | `/api/partite/:id/stream` | Fonti streaming (HLS, chiave + qualità) |
| GET | `/api/watch/:key/:quality/status` | `{ attivo: true/false }` |
| GET | `/api/watch/:key/:quality/index.m3u8` | Playlist HLS riscritta (segmenti diretti sul CDN) |
| POST | `/api/sync` | Sync da football-data.org (solo self-hosting, richiede `FOOTBALL_DATA_KEY`) |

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

## Deploy online (gratis)

Il progetto include: `vercel.json` + `api/index.js` (Vercel),
`netlify.toml` + `netlify/functions/api.mjs` (Netlify), `worker.js` +
`wrangler.toml` (Cloudflare Workers), `Dockerfile`, `docker-compose.yml` +
`Caddyfile`, `render.yaml`, `deploy/cloud-init.yaml` (Oracle), `Procfile`,
`.github/workflows/ci.yml`.

Con l'architettura leggera i limiti di banda dei piani gratuiti non sono più un
problema (il video non passa dal tuo hosting). Cosa basta:

| Piattaforma | Carta? | Limiti (2026) | Adatta? |
|---|---|---|---|
| **Vercel Hobby** | no | 100 GB/mese di dati statici, 1M invocazioni funzioni/mese, no sleep | ✅ ideale |
| **Netlify Free** | no | 300 crediti/mese (statici + funzioni), 125k invocazioni | ✅ ideale |
| **Cloudflare Workers** | no | 100k richieste/giorno (statici illimitati) | ✅ ideale |
| **Render free** | no | 512 MB, 100 GB/mese, sleep dopo 15 min di inattività | ✅ ok |
| **Oracle Cloud Always Free** | sì (verifica) | VM sempre accesa, 10 TB/mese | ✅ ok (sovradimensionato) |
| **GitHub Pages** | no | solo file statici: niente `/api/*`, quindi non basta da solo | ❌ |

### Vercel (già online: https://calciostream.vercel.app)

Il sito è già online su **https://calciostream.vercel.app** (progetto Vercel `calciostream`).
Per rifare il deploy da questo repo:

1. Apri **https://vercel.com/new/clone?repository-url=https://github.com/AlessioArgentino/calciostream**
   (oppure su [vercel.com/new](https://vercel.com/new) importa il repo GitHub; per l'auto-deploy a ogni push collega il repo dal pannello Vercel con l'account GitHub proprietario).
2. Lascia le impostazioni rilevate da `vercel.json` (build `node scripts/build-data.mjs`,
   funzione `api/index.js` con rewrite di `/api/*` e `/health`) → **Deploy**.
3. In alternativa da terminale: `npx vercel --prod`.

### Netlify (2 minuti)

1. Apri **https://app.netlify.com/start/deploy?repository=https://github.com/AlessioArgentino/calciostream**
   (oppure **Add new site → Import an existing project**).
2. `netlify.toml` imposta già build `node scripts/build-data.mjs`, publish
   `public`, funzione `netlify/functions/api.mjs` su `/api/*` e `/health`.

### Cloudflare Workers (gratis, 100k req/giorno)

```bash
npm run build:data
npx wrangler login          # una volta sola
npx wrangler deploy
```

`wrangler.toml` serve `public/` come asset statici e manda solo `/api/*` e
`/health` al worker (`worker.js` → `src/serverless.js`). In alternativa, dalla
dashboard Cloudflare collega il repo GitHub con build command
`npm run build:data` e deploy command `npx wrangler deploy`.

### Render / Oracle / Docker / VPS

- **Render**: [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/AlessioArgentino/calciostream)
  → legge `render.yaml`, piano free, deploy automatico a ogni push.
- **Oracle Cloud Always Free**: crea una VM Ubuntu 24.04 (shape
  `VM.Standard.A1.Flex` o `VM.Standard.E2.1.Micro`), incolla
  [`deploy/cloud-init.yaml`](deploy/cloud-init.yaml) come initialization script
  e apri le porte 80/443 dalla Security List. Dettagli nel file.
- **Docker Compose / VPS / casa**:

  ```bash
  git clone https://github.com/AlessioArgentino/calciostream.git && cd calciostream
  docker compose up -d --build      # app + Caddy su http://<IP> (porta 80)
  ```

  Per HTTPS con dominio: crea `.env` con `SITE_ADDRESS=calciostream.tuodominio.it`
  (Caddy emette il certificato da solo). Senza Caddy:
  `docker build -t calciostream . && docker run -d -p 3000:3000 calciostream`.
- **Railway / Fly.io**: importa il repo (Railway) o `fly launch --now` (Fly, usa
  il Dockerfile).

### GitHub

Il repo è già pubblico su **https://github.com/AlessioArgentino/calciostream**.
Il workflow `.github/workflows/ci.yml` esegue a ogni push: controllo sintassi,
test del handler serverless senza rete, build dei dati statici e smoke test
degli endpoint.

---

## Configurazione

Copia `.env.example` in `.env` (o imposta le variabili dalla dashboard):

| Variabile | Default | Descrizione |
|---|---|---|
| `PORT` | `3000` | Porta HTTP (self-hosting) |
| `HOST` | `0.0.0.0` | Interfaccia di ascolto (self-hosting) |
| `FOOTBALL_DATA_KEY` | — | Chiave gratuita football-data.org per la sync (solo self-hosting) |

---

## Struttura

```
.
├── public/                     frontend statico (Vercel/Netlify/Workers/Express)
│   ├── index.html              shell SPA + meta CSP
│   ├── styles.css              design system "stadium night"
│   ├── app.js                  router SPA + home + watch view + player HLS custom
│   ├── favicon.svg
│   ├── vendor/hls.min.js       hls.js 1.7.5 self-hosted
│   └── data/                   JSON statici generati (partite.json, competizioni.json)
├── src/
│   ├── serverless.js           API portabile (Web Request/Response): usata ovunque
│   ├── app.js                  express (self-hosting): static, CSP, gzip, API, /api/sync
│   ├── server.js               avvio HTTP (0.0.0.0, graceful shutdown)
│   ├── services/
│   │   ├── store.js            dati (partite, competizioni)
│   │   ├── footballData.js     sync football-data.org
│   │   ├── streamFinder.js     fonti: manual + StreamFree + Calcio.ga
│   │   └── streamFree.js       token + playlist riscritta (segmenti diretti sul CDN)
│   └── data/                   competizioni.json, matches.json, stream-sources.json
├── api/index.js                Vercel Function (adapter Node → handleFetch)
├── netlify/functions/api.mjs   Netlify Function (v2)
├── worker.js + wrangler.toml   Cloudflare Workers + asset statici
├── scripts/build-data.mjs      genera public/data/*.json
├── public/index.html …
├── vercel.json / netlify.toml
├── Dockerfile / docker-compose.yml / Caddyfile / Procfile / render.yaml
├── deploy/cloud-init.yaml      Oracle Cloud Always Free
└── .github/workflows/ci.yml
```

---

## Note e limiti

- Gli stream gratuiti esistono solo **mentre la partita è in diretta** (o poco
  prima): per le partite di calendario la pagina mostra "Stream non ancora
  disponibile" e si attiva automaticamente quando la diretta parte.
- StreamFree al momento copre i match del giorno (soprattutto Premier League);
  Serie A e coppe compariranno quando il calendario si avvicina.
- I segmenti arrivano dal CDN TikTok con un wrapper WebP rimosso nel browser:
  se il CDN cambia formato/headers il player può smettere di riprodurre fino a un
  aggiornamento di `CleanTsLoader`/`rewritePlaylist`.
- Richiede un browser con MSE/ManagedMediaSource (Chrome, Edge, Firefox, Safari
  17+, iOS 17.1+): su browser molto vecchi appare un messaggio di errore.
- I dati delle partite sono reali (stagione 2026/27) ma risultati/orari futuri
  vanno verificati; dopo modifiche a `src/data/matches.json` rigenera i dati
  statici con `npm run build:data`.
- Progetto a scopo dimostrativo/didattico: l'utente è responsabile dell'uso dei
  contenuti e del rispetto delle leggi sul diritto d'autore nel proprio Paese.
