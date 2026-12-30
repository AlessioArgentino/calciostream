/* ==========================================================================
   CalcioStream — web app (vanilla JS, niente framework, niente iframe)
   - Home: hero + live + filtri + calendario raggruppato per giorno
   - Watch view (/partita/:id): player HLS custom (hls.js) senza pop-up
   - Router SPA con History API (link condivisibili, back/forward)
   ========================================================================== */

const TZ = 'Europe/Rome';
const API = '';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const main = $('#main');
const searchInput = $('#searchInput');
const searchForm = $('#searchForm');
const toastEl = $('#toast');
const apiStatusEl = $('#apiStatus');

/* -------------------------------------------------------------------------- */
/*  Costanti                                                                  */
/* -------------------------------------------------------------------------- */

const COMP_META = {
  'serie-a': { color: '#3d9bff' },
  'champions-league': { color: '#8b7bff' },
  'europa-league': { color: '#ff9f43' },
  'conference-league': { color: '#35d07f' },
  'coppa-italia': { color: '#ffd166' },
  'supercoppa-italiana': { color: '#ff6b6b' },
  'premier-league': { color: '#c084fc' },
  laliga: { color: '#ff5d73' },
  bundesliga: { color: '#ff4d4d' },
  'ligue-1': { color: '#38bdf8' },
  eredivisie: { color: '#fb923c' },
  'liga-portugal': { color: '#34d399' },
};

const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.4v13.2L19.4 12 8 5.4Z" fill="currentColor"/></svg>',
  pause:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.4" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/><rect x="13.4" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/></svg>',
  volOn:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.6v4.8h3.4L12 18.4V5.6L7.4 9.6H4Z" fill="currentColor" stroke="none"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6"/><path d="M18 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>',
  volOff:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.6v4.8h3.4L12 18.4V5.6L7.4 9.6H4Z" fill="currentColor" stroke="none"/><path d="m15.5 9.5 5 5"/><path d="m20.5 9.5-5 5"/></svg>',
  pip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.6"/><rect x="11.6" y="11.8" width="6.8" height="4.6" rx="1" fill="currentColor" stroke="none"/></svg>',
  fs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/></svg>',
  fsExit:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4"/><path d="M15 4v5h5"/><path d="M9 20v-5H4"/><path d="M15 20v-5h5"/></svg>',
  chevron:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  arrow:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m11 6-6 6 6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  retry:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 5v6h-6"/></svg>',
  ball: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m12 8.2 3 2.2-1.1 3.4h-3.8L9 10.4l3-2.2Z"/><path d="m12 3.2-.4 2.2M4.6 9.4l2 .9M19.4 9.4l-2 .9M7.6 18.8l1.5-1.9M16.4 18.8l-1.5-1.9"/></svg>',
  search:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
};

/* -------------------------------------------------------------------------- */
/*  Utilità                                                                   */
/* -------------------------------------------------------------------------- */

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(d);
};

const dayKey = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TZ }).format(d);
};

const todayKey = () => dayKey(new Date().toISOString());

function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n, 12));
  return dt.toISOString().slice(0, 10);
}

const dayKeyOf = (p) => {
  if (p.kickoff) return dayKey(p.kickoff);
  if (p.data) return p.data;
  return '';
};

function fmtDayLong(key) {
  if (!key) return '';
  const d = new Date(`${key}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return key;
  return new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }).format(d);
}

function fmtDayShort(key) {
  if (!key) return '';
  const t = todayKey();
  if (key === t) return 'Oggi';
  if (key === addDays(t, 1)) return 'Domani';
  const d = new Date(`${key}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return key;
  return new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ }).format(d);
}

function relDayLabel(key) {
  const t = todayKey();
  if (key === t) return 'Oggi';
  if (key === addDays(t, 1)) return 'Domani';
  if (key === addDays(t, -1)) return 'Ieri';
  const d = new Date(`${key}T12:00:00Z`);
  const w = new Intl.DateTimeFormat('it-IT', { weekday: 'long', timeZone: TZ }).format(d);
  return w.charAt(0).toUpperCase() + w.slice(1);
}

function hueFor(str) {
  let h = 0;
  for (const ch of String(str)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % 360;
}

function teamMono(name) {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let text;
  if (words.length >= 2) {
    text = words
      .slice(0, 3)
      .map((w) => w[0])
      .join('');
  } else {
    text = String(name || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3);
  }
  text = text.toUpperCase() || '?';
  return { text, hue: hueFor(name) };
}

const monoHtml = (name) => {
  const m = teamMono(name);
  return `<span class="mono" aria-hidden="true" style="--h:${m.hue}">${esc(m.text)}</span>`;
};

let toastTimer;
function toast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

function setApiStatus(ok) {
  if (!apiStatusEl) return;
  apiStatusEl.classList.toggle('err', !ok);
  const label = apiStatusEl.querySelector('.api-label');
  if (label) label.textContent = ok ? 'Online' : 'Offline';
  apiStatusEl.title = ok ? 'API attiva' : 'API non raggiungibile';
}

/* -------------------------------------------------------------------------- */
/*  Dati                                                                      */
/* -------------------------------------------------------------------------- */

let cache = { competizioni: null, partite: null, ts: 0 };
const CACHE_TTL = 60 * 1000;

async function api(path) {
  const res = await fetch(API + path, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    const err = new Error(res.status === 404 ? '404' : `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function loadData(force = false) {
  if (!force && cache.partite && Date.now() - cache.ts < CACHE_TTL) return cache;
  // Dati statici generati da scripts/build-data.mjs: nessuna funzione server
  // necessaria per l'elenco partite (funziona su qualsiasi hosting statico).
  const [comp, part] = await Promise.all([api('/data/competizioni.json'), api('/data/partite.json')]);
  cache = { competizioni: comp.competizioni || [], partite: part.partite || [], ts: Date.now() };
  return cache;
}

function compInfo(code) {
  const found = (cache.competizioni || []).find((c) => c.code === code);
  const meta = COMP_META[code] || {};
  return {
    code,
    nome: found?.nome || meta.nome || code,
    color: meta.color || '#2bf58a',
  };
}

/* -------------------------------------------------------------------------- */
/*  Stato home + router                                                       */
/* -------------------------------------------------------------------------- */

function parseHomeState() {
  const p = new URLSearchParams(location.search);
  return {
    competizione: p.get('competizione') || '',
    stato: p.get('stato') || '',
    da: p.get('da') || '',
    a: p.get('a') || '',
    q: p.get('q') || '',
  };
}

let homeState = parseHomeState();
let viewCleanup = null;
let renderSeq = 0;

function navigate(url, { replace = false } = {}) {
  if (replace) history.replaceState({}, '', url);
  else history.pushState({}, '', url);
  renderRoute();
}

window.addEventListener('popstate', () => renderRoute());

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a) return;
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(a.getAttribute('href'));
});

function updateNav() {
  const isHome = location.pathname === '/' || location.pathname === '';
  const isLive = isHome && homeState.stato === 'live';
  $$('.nav-link').forEach((a) => {
    const liveLink = a.dataset.nav === 'live';
    a.classList.toggle('active', liveLink ? isLive : isHome && !isLive);
  });
}

async function renderRoute() {
  if (viewCleanup) {
    try {
      viewCleanup();
    } catch {
      /* noop */
    }
    viewCleanup = null;
  }
  const seq = ++renderSeq;
  const path = location.pathname;
  const m = path.match(/^\/partita\/([^/]+)\/?$/);

  if (m) {
    homeState = parseHomeState();
    await renderWatch(decodeURIComponent(m[1]), seq);
  } else if (path === '/' || path === '' || path === '/index.html') {
    homeState = parseHomeState();
    searchInput.value = homeState.q;
    document.title = 'CalcioStream — Il calcio live, senza pop-up';
    await renderHome(seq);
  } else {
    renderNotFound('Pagina non trovata', 'La pagina che cerchi non esiste o è stata spostata.');
  }
  updateNav();
  window.scrollTo(0, 0);
}

/* -------------------------------------------------------------------------- */
/*  Home                                                                      */
/* -------------------------------------------------------------------------- */

function filterMatches(partite, s) {
  const q = s.q.trim().toLowerCase();
  return partite.filter((p) => {
    if (s.competizione && p.competizione !== s.competizione) return false;
    if (s.stato && p.stato !== s.stato) return false;
    const d = dayKeyOf(p);
    if (s.da && d < s.da) return false;
    if (s.a && d > s.a) return false;
    if (q && !`${p.casa} ${p.trasferta}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

function heroIntro({ liveCount, compCount, partiteCount, compact = false }) {
  return `<div>
    <span class="eyebrow"><span class="live-dot"></span>Gratis · zero pubblicità · zero pop-up</span>
    <h1>Il calcio live,<br><span>senza disturbi.</span></h1>
    <p class="hero-copy">Serie A, Champions League, Premier League e molto altro. Scegli la partita e guarda: player integrato nel sito, nessun redirect, nessun pop-up.</p>
    ${
      compact
        ? ''
        : `<div class="hero-actions">
            <a class="btn btn-primary" href="#filtri" data-action="scroll-calendario">${ICON.play}Guarda le partite</a>
            ${liveCount ? `<a class="btn btn-ghost" href="/?stato=live" data-link><span class="live-dot"></span>${liveCount} in diretta ora</a>` : ''}
          </div>
          <div class="hero-stats">
            <div class="hstat"><strong>${compCount}</strong><span>Competizioni</span></div>
            <div class="hstat"><strong>${partiteCount}</strong><span>Partite in calendario</span></div>
            <div class="hstat"><strong>0</strong><span>Pop-up</span></div>
          </div>`
    }
  </div>`;
}

function renderHomeSkeleton() {
  return `<div class="wrap">
    <section class="hero">
      ${heroIntro({ compact: true })}
      <div class="skeleton" style="height:300px;border-radius:26px"></div>
    </section>
    <div class="match-grid" style="margin-top:34px">
      ${Array.from({ length: 6 })
        .map(() => '<div class="skeleton sk-card"></div>')
        .join('')}
    </div>
  </div>`;
}

function teamRow(name, score) {
  const hasScore = score !== null && score !== undefined && score !== '';
  return `<div class="team-row">
    ${monoHtml(name)}
    <span class="team-name">${esc(name)}</span>
    ${hasScore ? `<span class="team-score">${esc(score)}</span>` : ''}
  </div>`;
}

function renderMatchCard(p) {
  const comp = compInfo(p.competizione);
  const live = p.stato === 'live';
  const finished = p.stato === 'finished';
  const hs = p.risultato ? p.risultato.casa : null;
  const as = p.risultato ? p.risultato.trasferta : null;

  let topRight;
  if (live) topRight = '<span class="live-pill">LIVE</span>';
  else if (finished) topRight = '<span class="mc-time is-ft">FT</span>';
  else topRight = `<span class="mc-time">${esc(fmtTime(p.kickoff) || '—')}</span>`;

  const note = p.note || (p.fase && p.fase !== comp.nome ? p.fase : '');
  const cta = live ? 'Guarda ora' : 'Dettagli';

  return `<a class="match-card ${live ? 'is-live' : ''}" href="/partita/${encodeURIComponent(p.id)}" data-link style="--c:${comp.color}">
    <div class="mc-top">
      <span class="comp-tag"><span class="comp-dot" style="--c:${comp.color}"></span>${esc(comp.nome)}</span>
      ${topRight}
    </div>
    <div class="mc-teams">
      ${teamRow(p.casa, hs)}
      ${teamRow(p.trasferta, as)}
    </div>
    <div class="mc-foot">
      <span class="mc-note">${esc(note)}</span>
      <span class="mc-cta">${cta} ${ICON.arrow}</span>
    </div>
  </a>`;
}

function renderFeatured(p, isLive) {
  if (!p) {
    return `<div class="featured">
      <div class="featured-top"><span class="featured-eyebrow">Calendario</span></div>
      <div class="featured-teams"><div class="featured-team"><span>Nessuna partita in programma</span></div></div>
    </div>`;
  }
  const comp = compInfo(p.competizione);
  const day = dayKeyOf(p);
  const sub = p.fase && p.fase !== comp.nome ? p.fase : '';
  return `<a class="featured" href="/partita/${encodeURIComponent(p.id)}" data-link style="--c:${comp.color}">
    <div class="featured-top">
      ${isLive ? '<span class="live-pill">LIVE ORA</span>' : '<span class="featured-eyebrow">PROSSIMA PARTITA</span>'}
      <span class="featured-comp"><span class="comp-dot" style="--c:${comp.color}"></span>${esc(comp.nome)}</span>
    </div>
    <div class="featured-teams">
      <div class="featured-team">${monoHtml(p.casa)}<span>${esc(p.casa)}</span></div>
      <em class="featured-vs">VS</em>
      <div class="featured-team">${monoHtml(p.trasferta)}<span>${esc(p.trasferta)}</span></div>
    </div>
    <div class="featured-bottom">
      <span class="featured-time">${
        isLive
          ? `In diretta ora${sub ? ` · ${esc(sub)}` : ''}`
          : `${esc(fmtDayLong(day))} · ${esc(fmtTime(p.kickoff))}`
      }<small>${isLive ? 'Stream pulito disponibile' : 'Prossima partita in calendario'}</small></span>
      <span class="btn btn-primary btn-sm">${ICON.play}${isLive ? 'Guarda ora' : 'Dettagli'}</span>
    </div>
  </a>`;
}

function nextUpcoming(partite) {
  const now = Date.now();
  const scheduled = partite.filter((p) => p.stato === 'scheduled' && p.kickoff).sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  return scheduled.find((p) => Date.parse(p.kickoff) >= now) || scheduled[0] || partite[0] || null;
}

function renderLiveSection(liveAll) {
  return `<section class="section live-section" id="live" aria-label="Partite in diretta">
    <div class="section-head">
      <h2><span class="live-dot"></span>In campo ora</h2>
      <span class="section-count">${liveAll.length} LIVE</span>
    </div>
    <div class="match-grid">${liveAll.map(renderMatchCard).join('')}</div>
  </section>`;
}

function presetRange(id) {
  const t = todayKey();
  if (id === 'oggi') return { da: t, a: t };
  if (id === 'domani') {
    const d = addDays(t, 1);
    return { da: d, a: d };
  }
  if (id === 'settimana') return { da: t, a: addDays(t, 7) };
  return { da: '', a: '' };
}

function renderChips(competizioni, counts, total) {
  const s = homeState;
  const all = `<button class="chip ${!s.competizione ? 'active' : ''}" type="button" data-comp="" style="--c:#2bf58a" aria-pressed="${!s.competizione}">Tutte <span class="chip-count">${total}</span></button>`;
  const rest = competizioni
    .map((c) => {
      const color = compInfo(c.code).color;
      const active = s.competizione === c.code;
      return `<button class="chip ${active ? 'active' : ''}" type="button" data-comp="${esc(c.code)}" style="--c:${color}" aria-pressed="${active}">
        <span class="comp-dot" style="--c:${color}"></span>${esc(c.nome)} <span class="chip-count">${counts[c.code] || 0}</span>
      </button>`;
    })
    .join('');
  return `<div class="chips" role="group" aria-label="Filtra per competizione">${all}${rest}</div>`;
}

function renderFilterBar() {
  const s = homeState;
  const presets = [
    { id: 'tutte', label: 'Tutte le date' },
    { id: 'oggi', label: 'Oggi' },
    { id: 'domani', label: 'Domani' },
    { id: 'settimana', label: 'Prossimi 7 giorni' },
  ];
  const activePreset = presets.find((x) => {
    const r = presetRange(x.id);
    return r.da === s.da && r.a === s.a;
  });
  const hasFilters = Boolean(s.competizione || s.stato || s.da || s.a || s.q);

  return `<div class="filters-bottom">
    <div class="qchips" role="group" aria-label="Filtri rapidi per data">
      ${presets
        .map(
          (x) =>
            `<button class="qchip ${activePreset?.id === x.id ? 'active' : ''}" type="button" data-preset="${x.id}" aria-pressed="${activePreset?.id === x.id}">${x.label}</button>`
        )
        .join('')}
    </div>
    <div class="date-range">
      <label>Da <input type="date" id="dateFrom" value="${esc(s.da)}" aria-label="Dal giorno"></label>
      <label>A <input type="date" id="dateTo" value="${esc(s.a)}" aria-label="Al giorno"></label>
    </div>
    ${hasFilters ? '<button class="link-btn filters-reset" type="button" data-action="reset-filters">Azzera filtri</button>' : ''}
  </div>`;
}

function renderResults(partite) {
  if (!partite.length) {
    return `<div class="empty">
      <span class="empty-icon">${ICON.ball}</span>
      <h3>Nessuna partita trovata</h3>
      <p>Prova a cambiare competizione, data o ricerca: il calendario copre tutte le partite delle prossime settimane.</p>
      <button class="btn btn-ghost btn-sm" type="button" data-action="reset-filters">Azzera filtri</button>
    </div>`;
  }

  const groups = new Map();
  for (const p of partite) {
    const k = dayKeyOf(p);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }

  const today = todayKey();
  const entries = [...groups.entries()].sort(([a], [b]) => {
    const pa = a < today ? 1 : 0;
    const pb = b < today ? 1 : 0;
    if (pa !== pb) return pa - pb;
    if (a === b) return 0;
    return pa === 0 ? (a < b ? -1 : 1) : a < b ? 1 : -1;
  });

  let pastStarted = false;
  return entries
    .map(([day, list]) => {
      const n = list.length;
      const isPast = day < today;
      let prefix = '';
      if (isPast && !pastStarted) {
        pastStarted = true;
        prefix = '<div class="past-head"><span>Risultati</span><span class="past-line"></span></div>';
      }
      return `${prefix}<section class="day-group" aria-label="${esc(fmtDayLong(day))}">
        <div class="day-head">
          <span class="day-label">${esc(relDayLabel(day))}</span>
          <span class="day-date">${esc(fmtDayLong(day))}</span>
          <span class="day-count">${n} partit${n === 1 ? 'a' : 'e'}</span>
        </div>
        <div class="match-grid">${list.map(renderMatchCard).join('')}</div>
      </section>`;
    })
    .join('');
}

function renderHomeContent() {
  const { competizioni, partite } = cache;
  const prevChips = main.querySelector('.chips');
  const chipsScroll = prevChips ? prevChips.scrollLeft : 0;

  const s = homeState;
  const filtered = filterMatches(partite, s);
  const counts = {};
  for (const p of partite) counts[p.competizione] = (counts[p.competizione] || 0) + 1;
  const liveAll = partite.filter((p) => p.stato === 'live');
  const hasFilters = Boolean(s.competizione || s.stato || s.da || s.a || s.q);
  const featured = liveAll[0] || nextUpcoming(partite);
  const featuredLive = Boolean(featured && featured.stato === 'live');

  main.innerHTML = `<div class="wrap">
    <section class="hero">
      ${heroIntro({ liveCount: liveAll.length, compCount: competizioni.length, partiteCount: partite.length })}
      ${renderFeatured(featured, featuredLive)}
    </section>

    ${!hasFilters && liveAll.length ? renderLiveSection(liveAll) : ''}

    <div class="filters" id="filtri" role="region" aria-label="Filtri partite">
      ${renderChips(competizioni, counts, partite.length)}
      ${renderFilterBar()}
    </div>

    <div id="results">
      <div class="section-head" style="margin-top:30px">
        <h2>${hasFilters ? 'Risultati' : 'Calendario'}</h2>
        <span class="section-count">${filtered.length} partit${filtered.length === 1 ? 'a' : 'e'}</span>
      </div>
      ${renderResults(filtered)}
    </div>
  </div>`;

  const chips = main.querySelector('.chips');
  if (chips) chips.scrollLeft = chipsScroll;
  bindHomeEvents();
}

function bindHomeEvents() {
  $$('.chip[data-comp]', main).forEach((btn) => {
    btn.addEventListener('click', () => applyHomeState({ competizione: btn.dataset.comp || '' }));
  });
  $$('.qchip[data-preset]', main).forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = presetRange(btn.dataset.preset);
      applyHomeState({ da: r.da, a: r.a });
    });
  });
  const from = $('#dateFrom');
  const to = $('#dateTo');
  if (from) from.addEventListener('change', () => applyHomeState({ da: from.value }));
  if (to) to.addEventListener('change', () => applyHomeState({ a: to.value }));
}

function resetHomeFilters() {
  searchInput.value = '';
  applyHomeState({ competizione: '', stato: '', da: '', a: '', q: '' });
}

function applyHomeState(patch) {
  homeState = { ...homeState, ...patch };
  const params = new URLSearchParams();
  for (const k of ['competizione', 'stato', 'da', 'a', 'q']) {
    const v = String(homeState[k] || '').trim();
    if (v) params.set(k, v);
  }
  const qs = params.toString();
  history.replaceState({}, '', qs ? `/?${qs}` : '/');
  updateNav();
  renderHomeContent();
}

async function renderHome(seq) {
  if (!cache.partite) {
    main.innerHTML = renderHomeSkeleton();
    try {
      await loadData(true);
      setApiStatus(true);
    } catch (e) {
      setApiStatus(false);
      if (seq !== renderSeq) return;
      renderLoadError(e);
      return;
    }
    if (seq !== renderSeq) return;
    renderHomeContent();
    return;
  }
  renderHomeContent();
  if (Date.now() - cache.ts > CACHE_TTL) {
    loadData(true)
      .then(() => {
        if (seq === renderSeq && location.pathname === '/') {
          setApiStatus(true);
          renderHomeContent();
        }
      })
      .catch(() => setApiStatus(false));
  }
}

function renderLoadError(e) {
  main.innerHTML = `<div class="wrap">
    <div class="empty" style="margin-top:50px">
      <span class="empty-icon">${ICON.ball}</span>
      <h3>Impossibile caricare le partite</h3>
      <p>L'API non risponde (${esc(e?.message || 'errore di rete')}). Controlla la connessione e riprova.</p>
      <button class="btn btn-primary btn-sm" type="button" data-action="retry-home">${ICON.retry}Riprova</button>
    </div>
  </div>`;
}

function renderNotFound(title = 'Pagina non trovata', msg = '') {
  document.title = 'Pagina non trovata — CalcioStream';
  main.innerHTML = `<div class="wrap">
    <div class="not-found">
      <span class="code">404</span>
      <h1>${esc(title)}</h1>
      <p>${esc(msg || 'La pagina che cerchi non esiste.')}</p>
      <a class="btn btn-primary btn-sm" href="/" data-link>${ICON.back}Torna al calendario</a>
    </div>
  </div>`;
}

/* -------------------------------------------------------------------------- */
/*  Watch view                                                                */
/* -------------------------------------------------------------------------- */

function pickSideMatches(partita, partite) {
  const now = Date.now();
  const others = (partite || []).filter((p) => p.id !== partita.id);
  const upcoming = others.filter((p) => {
    if (p.stato === 'live') return true;
    if (p.stato === 'scheduled') return true;
    if (p.kickoff && Date.parse(p.kickoff) > now - 3 * 60 * 60 * 1000) return true;
    return false;
  });
  const same = upcoming.filter((p) => p.competizione === partita.competizione);
  const rest = upcoming.filter((p) => p.competizione !== partita.competizione);
  return [...same, ...rest].slice(0, 6);
}

function renderSideItem(p) {
  const comp = compInfo(p.competizione);
  const live = p.stato === 'live';
  const when = live ? '<span class="live-text">LIVE</span>' : esc(fmtDayShort(dayKeyOf(p)) + (p.kickoff ? ` · ${fmtTime(p.kickoff)}` : ''));
  return `<a class="side-item" href="/partita/${encodeURIComponent(p.id)}" data-link>
    <div class="side-main">
      <div class="side-teams">${esc(p.casa)} <em>vs</em> ${esc(p.trasferta)}</div>
      <div class="side-sub">${when} · ${esc(comp.nome)}</div>
    </div>
    <span class="side-go" aria-hidden="true">${ICON.arrow}</span>
  </a>`;
}

function renderSideCard(partita) {
  const items = pickSideMatches(partita, cache.partite || []);
  return `<aside class="watch-side">
    <div class="side-card">
      <h2>Altre partite</h2>
      ${items.length ? `<div class="side-list">${items.map(renderSideItem).join('')}</div>` : '<p class="side-empty">Nessun altro match in calendario.</p>'}
    </div>
  </aside>`;
}

function renderWatchHead(partita) {
  const comp = compInfo(partita.competizione);
  const day = dayKeyOf(partita);
  const metaParts = [];
  if (day) metaParts.push(`<span>${esc(fmtDayLong(day))}${partita.kickoff ? ` · ${esc(fmtTime(partita.kickoff))}` : ''}</span>`);
  if (partita.fase && partita.fase !== comp.nome) metaParts.push(`<span class="sep"></span><span>${esc(partita.fase)}</span>`);
  if (partita.stato === 'live') metaParts.push('<span class="sep"></span><span class="live-pill">LIVE</span>');
  if (partita.risultato) metaParts.push(`<span class="sep"></span><strong>${esc(partita.risultato.casa)} - ${esc(partita.risultato.trasferta)}</strong>`);
  if (partita.note) metaParts.push(`<span class="sep"></span><span>${esc(partita.note)}</span>`);

  return `<div class="watch-top">
      <a class="back-link" href="/" data-link>${ICON.back}Tutte le partite</a>
      <span class="comp-tag"><span class="comp-dot" style="--c:${comp.color}"></span>${esc(comp.nome)}</span>
    </div>
    <h1 class="watch-title">${esc(partita.casa)} <span class="vs">vs</span> ${esc(partita.trasferta)}</h1>
    <div class="watch-meta">${metaParts.join('')}</div>`;
}

function renderFeatureStrip() {
  return `<div class="feature-strip">
    <span class="feature">${ICON.check}Nessuna pubblicità</span>
    <span class="feature">${ICON.check}Nessun pop-up</span>
    <span class="feature">${ICON.check}Nessun redirect</span>
    <span class="feature">${ICON.check}Player integrato</span>
  </div>`;
}

function renderPlayerShell(fonte) {
  return `<div class="player-shell" id="playerShell" data-state="connecting" tabindex="0" aria-label="Player video">
      <video id="video" playsinline preload="auto"></video>
      <div class="player-overlay" id="playerOverlay" data-kind="connecting"></div>
      <button class="unmute-pill hidden" id="btnUnmute" type="button">${ICON.volOff}Attiva audio</button>
      <div class="player-controls" id="playerControls">
        <div class="pc-row">
          <button class="pc-btn" id="btnPlay" type="button" aria-label="Play"></button>
          <button class="pc-btn" id="btnMute" type="button" aria-label="Disattiva audio"></button>
          <input class="pc-vol" id="volSlider" type="range" min="0" max="1" step="0.02" value="1" aria-label="Volume">
          <button class="pc-live" id="btnLive" type="button" title="Torna alla diretta"><span class="live-dot"></span>LIVE</button>
          <span class="pc-grow"></span>
          <div class="pc-quality" id="qualityBox">
            <button class="pc-btn pc-btn-text" id="btnQuality" type="button" aria-haspopup="true" aria-expanded="false"></button>
            <div class="quality-menu" id="qualityMenu" role="menu"></div>
          </div>
          <button class="pc-btn hidden" id="btnPip" type="button" aria-label="Picture-in-picture">${ICON.pip}</button>
          <button class="pc-btn" id="btnFs" type="button" aria-label="Schermo intero">${ICON.fs}</button>
        </div>
      </div>
    </div>
    ${renderFeatureStrip()}
    <div class="source-card">
      <div class="source-left">
        <span class="source-badge">HLS</span>
        <div>
          <strong>${esc(fonte.nome || 'StreamFree')}</strong>
          <span class="sub">${esc(fonte.nota || 'Flusso pulito via proxy CalcioStream — nessun iframe, nessuna pubblicità.')}</span>
        </div>
      </div>
      <span class="status-chip" id="playerStatusChip">Connessione…</span>
    </div>`;
}

async function renderWatch(id, seq) {
  main.innerHTML = `<div class="wrap">
    <div class="watch">
      <div class="watch-top"><a class="back-link" href="/" data-link>${ICON.back}Tutte le partite</a></div>
      <div class="skeleton" style="height:44px;width:min(560px,80%);margin-bottom:14px"></div>
      <div class="skeleton" style="aspect-ratio:16/9;border-radius:22px"></div>
    </div>
  </div>`;

  // I dati della partita arrivano dal file statico /data/partite.json (nessuna
  // funzione server necessaria); l'unica chiamata dinamica è la risoluzione
  // dello stream, che restituisce fonti e qualità disponibili.
  let streams = null;
  let streamError = null;
  try {
    streams = await api(`/api/partite/${encodeURIComponent(id)}/stream`);
  } catch (e) {
    streamError = e;
  }
  await loadData().catch(() => null);
  if (seq !== renderSeq) return;

  const partita = (cache.partite || []).find((p) => p.id === id) || null;
  if (!partita) {
    if (streamError && streamError.status !== 404) {
      main.innerHTML = `<div class="wrap"><div class="empty" style="margin-top:50px">
        <span class="empty-icon">${ICON.ball}</span>
        <h3>Impossibile caricare la partita</h3>
        <p>${esc(streamError.message)}</p>
        <button class="btn btn-primary btn-sm" type="button" data-action="retry-watch">${ICON.retry}Riprova</button>
      </div></div>`;
    } else {
      renderNotFound('Partita non trovata', 'Questo match non è nel calendario di CalcioStream.');
    }
    return;
  }
  if (!streams) {
    main.innerHTML = `<div class="wrap"><div class="empty" style="margin-top:50px">
      <span class="empty-icon">${ICON.ball}</span>
      <h3>Impossibile verificare lo stream</h3>
      <p>${esc(streamError?.message || 'Errore di rete')}</p>
      <button class="btn btn-primary btn-sm" type="button" data-action="retry-watch">${ICON.retry}Riprova</button>
    </div></div>`;
    return;
  }

  document.title = `${partita.casa} vs ${partita.trasferta} — CalcioStream`;

  const fonti = (streams.fonti || []).filter((f) => f.tipo === 'hls' && f.url && f.chiave);
  const fonte = fonti[0] || null;

  if (!fonte) {
    main.innerHTML = `<div class="wrap">
      <div class="watch">
        ${renderWatchHead(partita)}
        <div class="watch-layout">
          <div class="watch-main">
            <div class="empty" style="margin-top:0">
              <span class="empty-icon">${ICON.ball}</span>
              <h3>Stream non ancora disponibile</h3>
              <p>Per questa partita non c'è ancora un flusso attivo. Gli stream vengono pubblicati di solito poco prima del fischio d'inizio: riprova più tardi.</p>
              <a class="btn btn-ghost btn-sm" href="/" data-link>${ICON.back}Torna al calendario</a>
            </div>
            ${renderFeatureStrip()}
          </div>
          ${renderSideCard(partita)}
        </div>
      </div>
    </div>`;
    return;
  }

  main.innerHTML = `<div class="wrap">
    <div class="watch">
      ${renderWatchHead(partita)}
      <div class="watch-layout">
        <div class="watch-main">
          ${renderPlayerShell(fonte)}
        </div>
        ${renderSideCard(partita)}
      </div>
    </div>
  </div>`;

  initPlayer(fonte);
}

/* -------------------------------------------------------------------------- */
/*  Player HLS custom (nessun iframe, nessun pop-up)                          */
/* -------------------------------------------------------------------------- */

// I segmenti del CDN TikTok sono MPEG-TS puri preceduti da un piccolo header
// RIFF/WEBP (~42 byte, non un'immagine reale). Cerchiamo il primo sync byte TS
// (0x47) che si ripete ogni 188 byte per 4 pacchetti e tagliamo il prefisso,
// così hls.js riceve MPEG-TS valido. Tutto avviene nel browser: nessun byte di
// video passa dal nostro server.
function tsOffsetFromWebp(bytes) {
  if (bytes.length < 752) return 0;
  const isRiff = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46; // "RIFF"
  if (!isRiff) return 0;
  for (let o = 0; o <= 200 && o + 564 < bytes.length; o++) {
    if (bytes[o] === 0x47 && bytes[o + 188] === 0x47 && bytes[o + 376] === 0x47 && bytes[o + 564] === 0x47) {
      return o;
    }
  }
  return 0;
}

function makeCleanTsLoader() {
  const Base = window.Hls && Hls.DefaultConfig && Hls.DefaultConfig.loader;
  if (!Base) return null;
  return class CleanTsLoader extends Base {
    load(context, config, callbacks) {
      const isFragment = Boolean(context && (context.type === 'media-fragment' || context.type === 'fragment'));
      if (!isFragment || !callbacks || !callbacks.onSuccess) {
        super.load(context, config, callbacks);
        return;
      }
      const originalOnSuccess = callbacks.onSuccess;
      const wrapped = {
        ...callbacks,
        onSuccess: (response, stats, ctx, networkDetails) => {
          try {
            if (response && response.data instanceof ArrayBuffer) {
              const bytes = new Uint8Array(response.data);
              const off = tsOffsetFromWebp(bytes);
              if (off > 0) response.data = bytes.slice(off).buffer;
            }
          } catch {
            /* in caso di dubbio lascia il buffer originale */
          }
          originalOnSuccess(response, stats, ctx, networkDetails);
        },
      };
      super.load(context, config, wrapped);
    }
  };
}

function initPlayer(fonte) {
  const shell = $('#playerShell');
  const video = $('#video');
  const overlay = $('#playerOverlay');
  const statusChip = $('#playerStatusChip');
  const btnPlay = $('#btnPlay');
  const btnMute = $('#btnMute');
  const btnLive = $('#btnLive');
  const btnFs = $('#btnFs');
  const btnPip = $('#btnPip');
  const btnUnmute = $('#btnUnmute');
  const volSlider = $('#volSlider');
  const qualityBox = $('#qualityBox');
  const btnQuality = $('#btnQuality');
  const qualityMenu = $('#qualityMenu');

  const qualita = Array.isArray(fonte.qualita) && fonte.qualita.length ? fonte.qualita : ['1080p', '720p', '540p'];
  const streamKey = fonte.chiave;

  // qualità preferita (persistita)
  let savedQuality = null;
  let savedVolume = null;
  try {
    savedQuality = localStorage.getItem('cs_quality');
    savedVolume = localStorage.getItem('cs_volume');
  } catch {
    /* storage non disponibile */
  }
  let currentQuality = qualita.includes(savedQuality) ? savedQuality : qualita.includes('1080p') ? '1080p' : qualita[0];
  const initialVolume = savedVolume === null ? 1 : Math.min(1, Math.max(0, Number(savedVolume)));
  if (!Number.isNaN(initialVolume)) video.volume = initialVolume;

  let hls = null;
  let state = 'connecting';
  let destroyed = false;
  let forcedMute = false;
  let retryTimer = null;
  let hideTimer = null;
  let waitTimer = null;
  const abort = new AbortController();
  const on = (el, ev, fn, opts = {}) => el && el.addEventListener(ev, fn, { ...opts, signal: abort.signal });

  /* ---- overlay ---- */
  const OVERLAY = {
    connecting: '<div class="spinner"></div><p class="ov-title">Connessione allo stream…</p>',
    waiting:
      '<div class="rings"><span></span><span></span><span></span></div><p class="ov-title">In attesa della diretta</p><p class="ov-sub">Il player si collegherà automaticamente appena lo stream sarà attivo. Puoi lasciare questa pagina aperta.</p>',
    buffering: '<div class="spinner spinner-sm"></div>',
    paused: `<button class="big-play" id="overlayPlay" type="button" aria-label="Riprendi la riproduzione">${ICON.play}</button>`,
    error: (msg) =>
      `<div class="ov-icon">!</div><p class="ov-title">${esc(msg || 'Stream non disponibile')}</p><button class="btn btn-ghost btn-sm" id="overlayRetry" type="button">${ICON.retry}Riprova</button>`,
  };

  function renderOverlay(kind, msg) {
    if (!overlay) return;
    overlay.dataset.kind = kind;
    overlay.innerHTML = typeof OVERLAY[kind] === 'function' ? OVERLAY[kind](msg) : OVERLAY[kind] || '';
  }

  function syncStatusChip(s) {
    if (!statusChip) return;
    const labels = {
      connecting: 'Connessione…',
      waiting: 'In attesa',
      buffering: 'Buffering…',
      playing: 'In diretta',
      paused: 'In pausa',
      error: 'Offline',
    };
    statusChip.textContent = labels[s] || 'Connessione…';
    statusChip.classList.toggle('live', s === 'playing' || s === 'paused');
    statusChip.classList.toggle('off', s === 'waiting' || s === 'error');
  }

  function updatePlayIcon() {
    if (btnPlay) btnPlay.innerHTML = video.paused ? ICON.play : ICON.pause;
    if (btnPlay) btnPlay.setAttribute('aria-label', video.paused ? 'Play' : 'Pausa');
  }

  function setState(next, msg) {
    state = next;
    shell.dataset.state = next;
    renderOverlay(next, msg);
    syncStatusChip(next);
    updatePlayIcon();
    if (next === 'playing') {
      shell.classList.remove('hide-controls');
      scheduleHide();
    } else {
      shell.classList.remove('hide-controls');
      clearTimeout(hideTimer);
    }
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (state === 'playing' && !qualityBox.classList.contains('open')) shell.classList.add('hide-controls');
    }, 2800);
  }

  function showControls() {
    shell.classList.remove('hide-controls');
    if (state === 'playing' && !qualityBox.classList.contains('open')) scheduleHide();
  }

  /* ---- audio ---- */
  function syncMuteUI() {
    const muted = video.muted || video.volume === 0;
    if (btnMute) {
      btnMute.innerHTML = muted ? ICON.volOff : ICON.volOn;
      btnMute.setAttribute('aria-label', muted ? 'Attiva audio' : 'Disattiva audio');
    }
    if (volSlider && document.activeElement !== volSlider) volSlider.value = muted ? 0 : String(video.volume);
  }

  function hideUnmute() {
    if (btnUnmute) btnUnmute.classList.add('hidden');
  }

  function showUnmute() {
    if (btnUnmute && video.muted) btnUnmute.classList.remove('hidden');
  }

  function tryPlay() {
    const p = video.play();
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        if (destroyed) return;
        if (err && err.name === 'NotAllowedError' && !video.muted) {
          // autoplay con audio bloccato: parte muto, l'utente riattiva l'audio con un tocco
          forcedMute = true;
          video.muted = true;
          syncMuteUI();
          video
            .play()
            .then(() => showUnmute())
            .catch(() => {});
        }
      });
    }
  }

  function togglePlay() {
    if (state === 'connecting' || state === 'waiting' || state === 'error') return;
    if (video.paused) {
      tryPlay();
    } else {
      video.pause();
    }
  }

  function closeQualityMenu() {
    qualityBox.classList.remove('open');
    btnQuality.setAttribute('aria-expanded', 'false');
  }

  /* ---- qualità ---- */
  function renderQualityMenu() {
    btnQuality.innerHTML = `${esc(currentQuality)} ${ICON.chevron}`;
    qualityMenu.innerHTML = qualita
      .map(
        (q) =>
          `<button class="q-option ${q === currentQuality ? 'active' : ''}" type="button" role="menuitemradio" aria-checked="${q === currentQuality}" data-q="${esc(q)}">${esc(q)}</button>`
      )
      .join('');
  }

  /* ---- hls.js ---- */
  function destroyHls() {
    if (hls) {
      try {
        hls.destroy();
      } catch {
        /* noop */
      }
      hls = null;
    }
  }

  function statusUrl() {
    return `/api/watch/${encodeURIComponent(streamKey)}/${encodeURIComponent(currentQuality)}/status`;
  }

  function streamUrl() {
    return `/api/watch/${encodeURIComponent(streamKey)}/${encodeURIComponent(currentQuality)}/index.m3u8`;
  }

  // Controlla prima se lo stream è attivo: se non lo è, mostra "In attesa della
  // diretta" e continua a controllare senza avviare inutilmente hls.js.
  async function checkAndLoad() {
    if (destroyed) return;
    clearTimeout(retryTimer);
    clearTimeout(waitTimer);
    destroyHls();
    setState('connecting');
    let attivo = false;
    try {
      const r = await fetch(statusUrl(), { signal: abort.signal, headers: { Accept: 'application/json' } });
      if (r.ok) attivo = Boolean((await r.json()).attivo);
    } catch {
      if (destroyed) return;
    }
    if (destroyed) return;
    if (attivo) loadHls();
    else waitForStream();
  }

  function waitForStream() {
    if (destroyed) return;
    setState('waiting');
    clearTimeout(waitTimer);
    waitTimer = setTimeout(async () => {
      if (destroyed) return;
      try {
        const r = await fetch(statusUrl(), { signal: abort.signal, headers: { Accept: 'application/json' } });
        const attivo = r.ok ? Boolean((await r.json()).attivo) : false;
        if (destroyed) return;
        if (attivo) loadHls();
        else waitForStream();
      } catch {
        if (!destroyed) waitForStream();
      }
    }, 3500);
  }

  function scheduleReload(ms = 2500) {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      if (!destroyed) checkAndLoad();
    }, ms);
  }

  function loadHls() {
    if (destroyed) return;
    clearTimeout(waitTimer);
    destroyHls();
    clearTimeout(retryTimer);
    setState('connecting');

    const url = streamUrl();

    if (!window.Hls || !Hls.isSupported()) {
      // Browser senza MSE / ManagedMediaSource (Safari e iOS molto vecchi):
      // i segmenti richiedono lo spacchettamento WebP lato browser, quindi
      // niente fallback nativo: mostriamo un messaggio chiaro.
      setState('error', 'Player non supportato da questo browser. Aggiorna Safari/iOS oppure usa Chrome, Edge o Firefox.');
      return;
    }

    const CleanTsLoader = makeCleanTsLoader();
    hls = new Hls({
      enableWorker: true,
      lowLatencyMode: false,
      liveSyncDurationCount: 3,
      liveMaxLatencyDurationCount: 9,
      maxBufferLength: 24,
      backBufferLength: 30,
      manifestLoadingMaxRetry: 2,
      manifestLoadingRetryDelay: 800,
      levelLoadingMaxRetry: 2,
      levelLoadingRetryDelay: 800,
      fragLoadingMaxRetry: 4,
      fragLoadingRetryDelay: 800,
      startLevel: -1,
      ...(CleanTsLoader ? { loader: CleanTsLoader } : {}),
    });

    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      if (destroyed) return;
      if (state === 'connecting') setState('buffering');
      tryPlay();
    });

    hls.on(Hls.Events.LEVEL_LOADED, (_evt, data) => {
      if (destroyed) return;
      const frags = data?.details?.fragments?.length || 0;
      if (frags === 0) {
        if (state !== 'waiting') setState('waiting');
      } else if (state === 'waiting') {
        setState('buffering');
        tryPlay();
      }
    });

    hls.on(Hls.Events.ERROR, (_evt, data) => {
      if (destroyed || !data || !data.fatal) return;
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        try {
          hls.recoverMediaError();
        } catch {
          /* noop */
        }
        return;
      }
      // errore di rete fatale: riconnettiamo automaticamente
      destroyHls();
      setState('connecting');
      scheduleReload(2200);
    });

    hls.attachMedia(video);
    hls.on(Hls.Events.MEDIA_ATTACHED, () => {
      if (!destroyed && hls) hls.loadSource(url);
    });
  }

  /* ---- eventi video ---- */
  on(video, 'playing', () => {
    if (destroyed) return;
    setState('playing');
    if (forcedMute && video.muted) showUnmute();
  });
  on(video, 'pause', () => {
    if (destroyed) return;
    if (state === 'playing' || state === 'buffering') setState('paused');
  });
  on(video, 'waiting', () => {
    if (destroyed) return;
    if (state === 'playing') setState('buffering');
  });
  on(video, 'volumechange', () => {
    if (destroyed) return;
    syncMuteUI();
    if (!video.muted) hideUnmute();
    try {
      localStorage.setItem('cs_volume', String(video.volume));
    } catch {
      /* noop */
    }
  });
  on(video, 'click', () => {
    shell.focus({ preventScroll: true });
    togglePlay();
  });

  /* ---- click sul player / overlay ---- */
  on(shell, 'click', (e) => {
    if (e.target.closest('#overlayPlay') || (overlay.contains(e.target) && state === 'paused')) {
      togglePlay();
      return;
    }
    if (e.target.closest('#overlayRetry')) {
      checkAndLoad();
    }
  });

  /* ---- controlli ---- */
  on(btnPlay, 'click', () => togglePlay());

  on(btnMute, 'click', () => {
    forcedMute = false;
    hideUnmute();
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) video.volume = 0.7;
    } else {
      video.muted = true;
    }
    syncMuteUI();
  });

  on(btnUnmute, 'click', () => {
    forcedMute = false;
    video.muted = false;
    if (video.volume === 0) video.volume = 0.7;
    hideUnmute();
    syncMuteUI();
  });

  on(volSlider, 'input', () => {
    const v = Number(volSlider.value);
    video.volume = v;
    video.muted = v === 0;
    if (v > 0) forcedMute = false;
  });

  on(btnLive, 'click', () => {
    try {
      if (hls && typeof hls.liveSyncPosition === 'number' && Number.isFinite(hls.liveSyncPosition)) {
        video.currentTime = Math.max(0, hls.liveSyncPosition - 0.5);
      } else if (video.seekable && video.seekable.length) {
        video.currentTime = Math.max(0, video.seekable.end(video.seekable.length - 1) - 0.5);
      }
      tryPlay();
    } catch {
      /* noop */
    }
  });

  on(btnQuality, 'click', (e) => {
    e.stopPropagation();
    const open = qualityBox.classList.toggle('open');
    btnQuality.setAttribute('aria-expanded', String(open));
    showControls();
  });

  on(qualityMenu, 'click', (e) => {
    const opt = e.target.closest('[data-q]');
    if (!opt) return;
    const q = opt.dataset.q;
    closeQualityMenu();
    if (q !== currentQuality) {
      currentQuality = q;
      try {
        localStorage.setItem('cs_quality', q);
      } catch {
        /* noop */
      }
      renderQualityMenu();
      toast(`Qualità ${q}`);
      checkAndLoad();
    }
  });

  on(document, 'click', (e) => {
    if (!qualityBox.contains(e.target)) closeQualityMenu();
  });

  on(btnFs, 'click', () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (shell.requestFullscreen) {
      shell.requestFullscreen().catch(() => {});
    } else if (video.webkitEnterFullscreen) {
      video.webkitEnterFullscreen();
    }
  });

  on(document, 'fullscreenchange', () => {
    if (btnFs) btnFs.innerHTML = document.fullscreenElement ? ICON.fsExit : ICON.fs;
    if (btnFs) btnFs.setAttribute('aria-label', document.fullscreenElement ? 'Esci da schermo intero' : 'Schermo intero');
  });

  if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
    btnPip.classList.remove('hidden');
    on(btnPip, 'click', async () => {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else await video.requestPictureInPicture();
      } catch {
        /* noop */
      }
    });
  } else {
    btnPip.classList.add('hidden');
  }

  /* ---- mostra/nascondi controlli ---- */
  on(shell, 'mousemove', showControls);
  on(shell, 'pointerdown', () => {
    showControls();
    if (!shell.contains(document.activeElement)) shell.focus({ preventScroll: true });
  });
  on(shell, 'focusin', showControls);

  /* ---- tastiera (quando il player ha il focus) ---- */
  on(shell, 'keydown', (e) => {
    if (e.target.closest('button, input')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === ' ' || k === 'k' || k === 'K') {
      e.preventDefault();
      togglePlay();
    } else if (k === 'm' || k === 'M') {
      btnMute.click();
    } else if (k === 'f' || k === 'F') {
      btnFs.click();
    } else if (k === 'ArrowUp') {
      e.preventDefault();
      video.volume = Math.min(1, +(video.volume + 0.05).toFixed(2));
      video.muted = false;
    } else if (k === 'ArrowDown') {
      e.preventDefault();
      video.volume = Math.max(0, +(video.volume - 0.05).toFixed(2));
    }
  });

  /* ---- cleanup ---- */
  function cleanup() {
    destroyed = true;
    abort.abort();
    clearTimeout(retryTimer);
    clearTimeout(hideTimer);
    clearTimeout(waitTimer);
    if (document.fullscreenElement === shell) document.exitFullscreen().catch(() => {});
    if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {});
    destroyHls();
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* noop */
    }
  }

  // registra la pulizia: verrà chiamata dal router quando si cambia vista
  viewCleanup = cleanup;

  /* ---- avvio ---- */
  if (qualita.length < 2) qualityBox.classList.add('hidden');
  renderQualityMenu();
  syncMuteUI();
  setState('connecting');
  checkAndLoad();
}

/* -------------------------------------------------------------------------- */
/*  Eventi globali                                                            */
/* -------------------------------------------------------------------------- */

main.addEventListener('click', (e) => {
  const reset = e.target.closest('[data-action="reset-filters"]');
  if (reset) {
    resetHomeFilters();
    return;
  }
  const scroll = e.target.closest('[data-action="scroll-calendario"]');
  if (scroll) {
    e.preventDefault();
    $('#filtri')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const retryHome = e.target.closest('[data-action="retry-home"]');
  if (retryHome) {
    cache = { competizioni: null, partite: null, ts: 0 };
    renderRoute();
    return;
  }
  const retryWatch = e.target.closest('[data-action="retry-watch"]');
  if (retryWatch) renderRoute();
});

let searchTimer;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const val = searchInput.value.trim();
  searchTimer = setTimeout(() => {
    if (location.pathname !== '/') {
      if (val) navigate(`/?q=${encodeURIComponent(val)}`);
    } else {
      applyHomeState({ q: val });
    }
  }, 260);
});

searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(searchTimer);
  const val = searchInput.value.trim();
  if (location.pathname !== '/') navigate(val ? `/?q=${encodeURIComponent(val)}` : '/');
  else applyHomeState({ q: val });
  searchInput.blur();
});

/* -------------------------------------------------------------------------- */
/*  Avvio                                                                     */
/* -------------------------------------------------------------------------- */

renderRoute();
