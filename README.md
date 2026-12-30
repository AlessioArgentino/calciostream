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

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/AlessioArgentino/calciostream)

Il progetto è pronto per qualsiasi piattaforma Node o container. File inclusi:
`Dockerfile`, `docker-compose.yml`, `Caddyfile`, `render.yaml`, `Procfile`,
`deploy/cloud-init.yaml`, `.github/workflows/ci.yml`.

### Quanto costa "gratis senza limiti"?

Non esiste un hosting gratuito senza alcun limite, tanto meno per il video:
a 1080p ogni spettatore consuma ~8–10 Mbps, cioè **~4–4,5 GB/ora** che passano
dal server. Detto questo, per uso personale ci sono opzioni gratuite con margini
enormi:

| Piattaforma | Costo | Limiti reali | Video 1080p |
|---|---|---|---|
| **Oracle Cloud Always Free** | 0 € per sempre (serve carta per la verifica) | 2 OCPU / 12 GB RAM ARM + 2 micro AMD, **10 TB/mese di traffico in uscita**, VM sempre accesa | ~2.000 ore/mese ✅ |
| **Render free** | 0 € (nessuna carta) | 512 MB RAM, 100 GB/mese, sleep dopo 15 min di inattività | ~22 ore/mese |
| **Railway / Fly.io / Koyeb** | trial o crediti | credito iniziale, poi a consumo | limitato |
| **Hugging Face Spaces (Docker)** | 0 € | 2 vCPU / 16 GB, sleep dopo inattività; pensato per demo, verifica i ToS | demo |
| **Cloudflare Workers** | 0 € | 100k richieste/giorno, richiede riscrittura su Workers; piano free non pensato per il video | sconsigliato |
| **PC di casa + Cloudflare Tunnel** | 0 € | nessun costo, ma il PC deve restare acceso | illimitato (la tua rete) |

**Scelta consigliata:** Render per partire in 2 minuti senza carta; **Oracle
Cloud Always Free** se vuoi una macchina sempre accesa con 10 TB/mese (di fatto
"senza limiti" per uso personale).

### Render (2 minuti, collegato a GitHub)

1. Clicca **Deploy to Render** (o apri
   `https://render.com/deploy?repo=https://github.com/AlessioArgentino/calciostream`).
2. Accedi con GitHub, scegli il nome del servizio e conferma: Render legge
   `render.yaml` e crea `calciostream` (piano free, health check `/health`,
   deploy automatico a ogni push).
3. In alternativa manuale: **New → Web Service** → build `npm ci --omit=dev`,
   start `npm start`.

> Piano free Render: il servizio va in sleep dopo 15 min senza traffico e
> riparte alla prima richiesta (qualche secondo). Un cron/ping esterno ogni
> 10 minuti (es. UptimeRobot gratuito) lo tiene sveglio.

### Oracle Cloud Always Free (sempre acceso, 10 TB/mese)

1. Crea un account su [oracle.com/cloud/free](https://www.oracle.com/cloud/free/)
   (carta di credito solo per la verifica, nessun addebito per le risorse Always Free).
2. **Compute → Instances → Create instance**:
   - Shape: `VM.Standard.A1.Flex` (Ampere ARM) — 1 OCPU / 6 GB sono più che
     sufficienti (Always Free arriva fino a 2 OCPU / 12 GB), oppure
     `VM.Standard.E2.1.Micro`;
   - Image: **Ubuntu 24.04**;
   - carica la tua chiave SSH;
   - in **Show advanced options → Management → Initialization script**
     incolla il contenuto di [`deploy/cloud-init.yaml`](deploy/cloud-init.yaml).
3. Nella subnet della VCN aggiungi una **Security List / Network Security Group**
   con ingresso `0.0.0.0/0` TCP porte **80** e **443**.
4. Dopo 1–2 minuti apri `http://<IP-pubblico-della-VM>`: Docker, l'app e Caddy
   (reverse proxy) sono già partiti.
5. Per il dominio: punta un record `A` all'IP e sulla VM esegui
   `cd /opt/calciostream && echo "SITE_ADDRESS=tuodominio.it" > .env && docker compose up -d`
   → Caddy emette il certificato HTTPS da solo.

### Docker Compose / VPS / casa

```bash
git clone https://github.com/AlessioArgentino/calciostream.git && cd calciostream
docker compose up -d --build      # app + Caddy su http://<IP> (porta 80)
```

Con un dominio basta creare `.env` con `SITE_ADDRESS=calciostream.tuodominio.it`
(HTTPS automatico). Senza Caddy, in alternativa:

```bash
docker build -t calciostream .
docker run -d --name calciostream -p 3000:3000 -e PORT=3000 calciostream
```

### Railway / Fly.io

- **Railway**: [railway.app](https://railway.app) → *New Project → Deploy from
  GitHub repo* (rileva il `Dockerfile`).
- **Fly.io**: `fly launch --now` (usa il Dockerfile), poi `fly status`.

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
├── docker-compose.yml      stack self-hosting (app + Caddy)
├── Caddyfile               reverse proxy HTTPS/HTTP
├── render.yaml             Render Blueprint (deploy one-click)
├── deploy/cloud-init.yaml  script per Oracle Cloud Always Free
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
