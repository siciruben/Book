'use strict';
/* GoRead · libreria e lettore EPUB e fumetti */

/* ======================= utilità ======================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* Con la barra di stato trasparente iOS calcola l'altezza della pagina come «schermo meno barra di stato»
   ma la disegna dall'alto: in fondo restano ~59pt vuoti. Si forza l'altezza reale dello schermo. */
(function fitViewport() {
  const root = document.documentElement;
  /* misura la fascia sotto l'orario: se c'è, la barra di stato è trasparente e l'app deve essere alta quanto lo schermo */
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  const typing = () => { const a = document.activeElement; return !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|number)$/.test(a.type))); };
  addEventListener('focusout', () => setTimeout(() => { if (!typing()) scrollTo(0, 0); }, 100));
  const apply = () => {
    if (typing()) return;
    const portrait = innerHeight >= innerWidth;
    const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    const deficit = full - innerHeight;
    /* all'apertura iOS a volte dichiara già l'altezza intera (deficit 0) ma impagina con quella ridotta:
       su iPhone con la fascia in alto si forza comunque. Un deficit grande è la tastiera aperta. */
    const underStatusBar = /iPhone/.test(navigator.userAgent) && probe.offsetHeight >= 20;
    /* body NON fixed: iOS disegna gli elementi fixed solo dentro la vecchia altezza della pagina e taglierebbe il fondo */
    if (navigator.standalone && deficit < 100 && (underStatusBar || deficit > 1)) { root.style.setProperty('--appH', full + 'px'); root.style.setProperty('--bpos', 'absolute'); }
    else { root.style.removeProperty('--appH'); root.style.removeProperty('--bpos'); }
  };
  /* le misure di iOS possono assestarsi in ritardo: si ricontrolla più volte */
  const recheck = () => { apply(); [60, 300, 1000, 2500].forEach(t => setTimeout(apply, t)); };
  recheck();
  ['resize', 'orientationchange', 'pageshow', 'load', 'focus', 'focusout'].forEach(e => addEventListener(e, recheck));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
})();
/* Feedback tattile.
   Android: navigator.vibrate, da codice, ovunque.
   iPhone: non esiste un'API. Il solo colpetto possibile è quello di un <input type="checkbox" switch> (iOS 17.4+),
   e DA iOS 26.5 parte solo se il dito tocca davvero un interruttore o la sua label: farlo «toccare» da codice
   (label.click()) non produce più niente. Quindi sugli elementi dove si vuole il colpetto si mette sopra, trasparente,
   una label con l'interruttore (hapLabel): il tocco dell'utente lo attiva e arriva comunque al pulsante sotto.
   Non si possono avere colpetti mentre si trascina un dito (cursore) né a comando (timer). */
const haptic = kind => {
  if (typeof S !== 'undefined' && S.haptic === false) return;
  if (navigator.vibrate) { try { navigator.vibrate(kind === 'success' ? [14, 70, 22] : 8); } catch (e) { /* ignora */ } }
};
const hapLabel = cond => navigator.vibrate ? '' :
  `<label class="hap" aria-hidden="true"${cond ? ` data-cond="${cond}"` : ''}><input type="checkbox" switch tabindex="-1"></label>`;
document.addEventListener('click', e => {
  const t = e.target;
  if (!t || !t.classList) return;
  if (t.matches('.hap input')) { e.stopPropagation(); return; }   /* il pulsante sotto riceve il click una volta sola */
  if (t.classList.contains('hap')) {
    if (S.haptic === false) { e.preventDefault(); return; }
    if (t.dataset.cond === 'goal') { if (R.goalHap) R.goalHap = false; else e.preventDefault(); }   /* solo se l'obiettivo è stato raggiunto */
  }
}, true);
const raf = () => new Promise(r => requestAnimationFrame(() => r()));
const cssq = s => (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&');
const nf = n => Number(n).toLocaleString('it-IT');
const ICON_SW = 2; // spessore del tratto delle icone (unico punto da ritoccare)
const ic = (d, w = 22) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="${ICON_SW}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  back: ic('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  list: ic('<path d="M4.5 6.5h15M4.5 12h15M4.5 17.5h9"/>'),
  search: ic('<circle cx="10.5" cy="10.5" r="6.2"/><path d="m15.2 15.2 5 5"/>'),
  mark: ic('<path d="M7.5 3.8h9A1.5 1.5 0 0 1 18 5.3v15.2l-6-4.3-6 4.3V5.3a1.5 1.5 0 0 1 1.5-1.5z"/>'),
  more: ic('<circle cx="5.5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor"/>'),
  grid: ic('<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>'),
  rows: ic('<rect x="4" y="5" width="16" height="5" rx="1.2"/><rect x="4" y="14" width="16" height="5" rx="1.2"/>'),
  x: ic('<path d="M6 6l12 12M18 6 6 18"/>'),
  play: ic('<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>'),
  pause: ic('<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3"/>'),
  stop: ic('<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/>'),
  copy: ic('<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>'),
  note: ic('<path d="M5 5h14v10l-5 5H5z"/><path d="M14 20v-5h5M8 9h8M8 12.5h4"/>'),
  trash: ic('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>'),
  home: ic('<path d="M4 10.6 12 4l8 6.6V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/>', 24),
  shelf: ic('<path d="M5 4.5v15M10.2 4.5v15M15.4 5.2l4 14.3"/>', 24),
  stats: ic('<path d="m3.8 17.8 5.6-5.6 3.6 3.4 7.2-8.4"/>', 24),
  plus: ic('<path d="M12 5v14M5 12h14" stroke-width="2.2"/>'),
  share: ic('<path d="M12 15.5V4M8 8l4-4 4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>')
};
const FONTS = [
  { id: 'crimson', n: 'Crimson', css: "'Crimson Pro','Iowan Old Style',Georgia,serif" },
  { id: 'lora', n: 'Lora', css: "'Lora',Georgia,serif" },
  { id: 'plex', n: 'Plex', css: "'IBM Plex Serif',Georgia,serif" },
  { id: 'instrument', n: 'Instrument', css: "'Instrument Serif',Georgia,serif" },
  { id: 'garamond', n: 'Garamond', css: "'Garamond','EB Garamond',Georgia,serif" },
  { id: 'mark', n: 'Mark', css: "'Mark',system-ui,-apple-system,sans-serif" },
  { id: 'literata', n: 'Literata', css: "'Literata',Georgia,serif" },
  { id: 'atkinson', n: 'Atkinson', css: "'Atkinson Hyperlegible',system-ui,sans-serif" },
  { id: 'sistema', n: 'Sistema', css: "system-ui,-apple-system,'Segoe UI',sans-serif" }
];
const THEMES = [
  { id: 'carta', n: 'Carta', bg: '#f8f1e3', fg: '#2a221b' },
  { id: 'seppia', n: 'Seppia', bg: '#efe1c0', fg: '#40332a' },
  { id: 'salvia', n: 'Salvia', bg: '#dfe8d8', fg: '#223228' },
  { id: 'ardesia', n: 'Ardesia', bg: '#28313c', fg: '#dde1e8' },
  { id: 'notte', n: 'Notte', bg: '#0b0a09', fg: '#bdb5a8' }
];
const HLC = { giallo: '#ffd60a', verde: '#34c759', azzurro: '#0a84ff', rosa: '#ff375f', sottolinea: '#8e8e93' };

let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  const sp = document.createElement('span'); sp.textContent = msg; t.replaceChildren(sp); t.classList.add('on');
  clearTimeout(toastT);
  if (ms) toastT = setTimeout(() => t.classList.remove('on'), ms);
}
function fmtMin(m) {
  if (m < 1) return 'meno di 1 min';
  m = Math.round(m);
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60), mm = m % 60;
  return h + ' h' + (mm ? ' ' + String(mm).padStart(2, '0') + ' min' : '');
}
const dayKey = d => { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function fold(s) {
  let o = '';
  for (const ch of s) {
    if (ch.length !== 1) { o += ch; continue; }
    if (/\s/.test(ch)) { o += ' '; continue; }
    const l = ch.toLowerCase();
    o += l.length === 1 ? (l.normalize('NFD').charAt(0) || l) : ch;
  }
  return o;
}

/* ======================= impostazioni ======================= */
const DEF = {
  rtheme: 'auto', font: 'crimson', size: 100, lh: 1.5, margin: 1, justify: true, hyphen: true, dropcap: true, mode: 'paged', spread: 'auto', turn: 'sfoglia',
  bright: 100, warm: 0, footer: 0, wpm: 238, wpmN: 0, wpmAuto: true, goal: 20, publisher: true, tapNav: true, haptic: true,
  libView: 'grid', sort: 'recent', shelves: [], days: {}, sess: {}, recentQ: [], ttsRate: 1, demoDone: false, hint: false
};
let S = Object.assign({}, DEF);
try { const j = localStorage.getItem('goread.s'); if (j) S = Object.assign({}, DEF, JSON.parse(j)); } catch (e) { /* storage non disponibile */ }
S.days = S.days || {}; S.sess = S.sess || {}; S.recentQ = Array.isArray(S.recentQ) ? S.recentQ : []; S.shelves = S.shelves || [];
if (S.rtheme === 'bianco') S.rtheme = 'carta';
let sT;
function saveSNow() { clearTimeout(sT); try { localStorage.setItem('goread.s', JSON.stringify(S)); } catch (e) { /* ignora */ } }
function saveS() { clearTimeout(sT); sT = setTimeout(saveSNow, 300); }

/* ======================= archivio (IndexedDB con ripiego in memoria) ======================= */
const DB = {
  db: null, useMem: false, mem: { books: new Map(), files: new Map() },
  open() {
    return new Promise((res, rej) => {
      const rq = indexedDB.open('goread', 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore('books', { keyPath: 'id' }); rq.result.createObjectStore('files', { keyPath: 'id' }); };
      rq.onsuccess = () => {
        const d = rq.result;
        d.onclose = () => { if (this.db === d) this.db = null; };
        d.onversionchange = () => { d.close(); if (this.db === d) this.db = null; };
        res(d);
      };
      rq.onerror = () => rej(rq.error);
      rq.onblocked = () => rej(new Error('blocked'));
    });
  },
  async init() {
    try { this.db = await this.open(); } catch (e) { this.db = null; this.useMem = true; }
  },
  /* Safari su iPhone chiude la connessione quando l'app va in secondo piano: si riapre e si riprova */
  async tx(store, mode, fn) {
    let last;
    for (let i = 0; i < 3; i++) {
      try {
        if (!this.db) this.db = await this.open();
        const db = this.db;
        return await new Promise((res, rej) => {
          const t = db.transaction(store, mode);
          const r = fn(t.objectStore(store));
          t.oncomplete = () => res(r && r.result);
          t.onerror = () => rej(t.error);
          t.onabort = () => rej(t.error);
        });
      } catch (e) { last = e; this.db = null; await sleep(120); }
    }
    throw last;
  },
  async all() { return this.useMem ? [...this.mem.books.values()] : this.tx('books', 'readonly', s => s.getAll()); },
  async put(rec) { if (this.useMem) { this.mem.books.set(rec.id, rec); return; } return this.tx('books', 'readwrite', s => s.put(rec)); },
  async putFile(id, buf) { if (this.useMem) { this.mem.files.set(id, buf); return; } return this.tx('files', 'readwrite', s => s.put({ id, buf })); },
  async file(id) {
    if (this.useMem) return this.mem.files.get(id);
    const r = await this.tx('files', 'readonly', s => s.get(id));
    if (!r) return null;
    return r.buf || (r.blob ? await r.blob.arrayBuffer() : null);
  },
  async del(id) {
    if (this.useMem) { this.mem.books.delete(id); this.mem.files.delete(id); return; }
    await this.tx('books', 'readwrite', s => s.delete(id));
    await this.tx('files', 'readwrite', s => s.delete(id));
  }
};

/* ======================= finestre modali ======================= */
function openSheet(title, html, cls) {
  const host = $('#sheetHost');
  const el = document.createElement('div');
  el.className = 'sheet-wrap';
  el.innerHTML = `<div class="backdrop"></div><section class="sheet ${cls || ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="sheet-h"><h2>${esc(title)}</h2><button class="ib" data-close aria-label="Chiudi">${I.x}</button></header><div class="sheet-b">${html}</div></section>`;
  host.appendChild(el);
  host.classList.add('on');
  el.close = () => { el.remove(); if (!host.children.length) host.classList.remove('on'); if (el.onclose) el.onclose(); };
  $('.backdrop', el).onclick = el.close;
  $('[data-close]', el).onclick = el.close;
  return el;
}
function confirmDlg(title, msg, ok, danger) {
  return new Promise(res => {
    let done = false;
    const s = openSheet(title, `<p class="muted" style="margin:0">${esc(msg)}</p><div class="row end"><button class="btn" data-no>Annulla</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok || 'Conferma')}</button></div>`);
    const fin = v => { if (done) return; done = true; s.close(); res(v); };
    $('[data-no]', s).onclick = () => fin(false);
    $('[data-ok]', s).onclick = () => fin(true);
    s.onclose = () => { if (!done) { done = true; res(false); } };
  });
}
function textDlg(title, value, label, multiline) {
  return new Promise(res => {
    let done = false;
    const field = multiline ? `<textarea id="dlgIn" aria-label="${esc(label)}">${esc(value)}</textarea>` : `<input id="dlgIn" class="field" aria-label="${esc(label)}" value="${esc(value)}" maxlength="60">`;
    const s = openSheet(title, `${field}<div class="row end"><button class="btn" data-no>Annulla</button><button class="btn primary" data-ok>Salva</button></div>`);
    const inp = $('#dlgIn', s);
    setTimeout(() => { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }, 60);
    const fin = v => { if (done) return; done = true; s.close(); res(v); };
    $('[data-no]', s).onclick = () => fin(null);
    $('[data-ok]', s).onclick = () => fin(inp.value);
    if (!multiline) inp.addEventListener('keydown', e => { if (e.key === 'Enter') fin(inp.value); });
    s.onclose = () => { if (!done) { done = true; res(null); } };
  });
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return; } catch (e) { /* ripiego */ }
  const s = openSheet('Copia il testo', `<p class="muted" style="margin:0">La copia automatica non è disponibile: seleziona e copia da qui.</p><textarea readonly id="cpIn" style="min-height:220px">${esc(t)}</textarea>`);
  const ta = $('#cpIn', s); ta.focus(); ta.select();
}

/* ======================= libreria, schede e scheda libro ======================= */
let books = [], libFilter = 'all', libShelf = null, libQuery = '', curTab = 'today', curBookId = null, bpTab = 'toc', gQuery = '';
const coverUrls = new Map();
function prep(b) {
  b.shelves = b.shelves || []; b.bookmarks = b.bookmarks || []; b.hl = b.hl || [];
  let c = 0;
  b.cum = b.spineChars.map(n => { const s = c; c += n; return s; });
  b.toc.forEach(t => { t.g = b.cum[t.spine] + t.off; });
  b.toc.sort((x, y) => x.g - y.g);
  return b;
}
const status = b => b.finished ? 'fin' : (b.progress > 0 ? 'read' : 'want');
const bookLeftMin = b => b.totalWords * (1 - clamp(b.progress, 0, 1)) / S.wpm;
const cppOf = b => b.cpp || 1800;
const totalPages = b => Math.max(1, Math.ceil(b.totalChars / cppOf(b)));
const gOf = b => b.cum[b.pos.spine] + b.pos.off;
const pageOf = (b, G) => Math.min(totalPages(b), Math.floor(G / cppOf(b)) + 1);
function chapAt(b, G) { let k = -1; b.toc.forEach((t, i) => { if (t.g <= G + 2) k = i; }); return k; }
const chapLabelOf = (b, G) => { const k = chapAt(b, G); return k < 0 ? 'Inizio' : b.toc[k].label; };
const tocLabelOf = (b, spine, off) => chapLabelOf(b, b.cum[spine] + off);
function coverUrl(b) {
  if (!b.cover) return null;
  if (!coverUrls.has(b.id)) coverUrls.set(b.id, URL.createObjectURL(b.cover));
  return coverUrls.get(b.id);
}
function hue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }

/* copertine generate: sei motivi geometrici, scelti dal titolo */
const dotsArt = (() => { let s = ''; const cols = ['#b5432a', '#2e4b3f', '#1d1914']; for (let r = 0; r < 6; r++) for (let c = 0; c < 5; c++) { const k = (r * 5 + c * 2 + r) % 7; s += `<circle cx="${34 + c * 33}" cy="${126 + r * 28}" r="${k % 3 === 0 ? 6.5 : 4}" fill="${cols[(r + c) % 3]}"/>`; } return s; })();
const wavesArt = [0, 1, 2, 3].map(i => `<path d="M-20 ${176 + i * 25}q25-20 50 0t50 0t50 0t50 0t50 0t50 0" fill="none" stroke="${i % 2 ? '#efe3c7' : '#2a5d6b'}" stroke-width="7" stroke-linecap="round"/>`).join('');
const COVERS = [
  { bg: '#e9dab9', ct: '#231b14', cs: '#eadfc4', art: '<circle cx="100" cy="204" r="44" fill="#b5432a"/><rect y="206" width="200" height="94" fill="#2f4d40"/><path d="M0 228h200M0 240h200M0 252h200" stroke="#e9dab9" stroke-opacity=".5" stroke-width="1.1"/>' },
  { bg: '#2e4b3f', ct: '#efe4cb', cs: '#cdbf9f', art: '<path d="M38 256a62 62 0 0 1 124 0z" fill="#ecdfc3"/><path d="M57 256a43 43 0 0 1 86 0z" fill="#c98b3a"/><path d="M76 256a24 24 0 0 1 48 0z" fill="#2e4b3f"/>' },
  { bg: '#cb8d3a', ct: '#1d1914', cs: '#3a2a14', art: '<svg x="0" y="0" width="200" height="268" viewBox="0 0 200 268"><g transform="rotate(-30 100 190)"><rect x="-90" y="150" width="380" height="30" fill="#1d1914"/><rect x="-90" y="188" width="380" height="14" fill="#f3ead6"/><rect x="-90" y="210" width="380" height="30" fill="#1d1914"/></g></svg>' },
  { bg: '#dbe5d6', ct: '#243126', cs: '#526a58', art: dotsArt },
  { bg: '#7a2b26', ct: '#f1e6cf', cs: '#d9b9a8', art: '<rect x="38" y="124" width="82" height="82" fill="#ecdfc3"/><circle cx="120" cy="200" r="40" fill="#c98b3a"/><rect x="46" y="200" width="68" height="66" fill="none" stroke="#ecdfc3" stroke-width="2"/>' },
  { bg: '#b9d0cf', ct: '#1f3036', cs: '#4d7480', art: wavesArt }
];
function coverEl(b) {
  const u = coverUrl(b);
  if (u) return `<div class="cover"><img src="${u}" alt="" draggable="false"></div>`;
  const c = COVERS[hue(b.title) % COVERS.length], L = b.title.length;
  const k = L <= 10 ? 1.22 : L <= 20 ? 1.04 : L <= 34 ? .88 : .74;
  return `<div class="cover gen" style="--ct:${c.ct};--cs:${c.cs};--k:${k};background:${c.bg}"><svg class="art" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${c.art}</svg><span class="g-t">${esc(b.title)}</span><span class="g-a">${esc(b.author)}</span></div>`;
}

/* ---- tempo di lettura, serie, record ---- */
function todaySecs() { return S.days[dayKey()] || 0; }
function streak() {
  const goal = S.goal * 60; let n = 0; const d = new Date();
  if ((S.days[dayKey(d)] || 0) < goal) d.setDate(d.getDate() - 1);
  while ((S.days[dayKey(d)] || 0) >= goal) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function bestStreak() {
  const goal = S.goal * 60, ks = Object.keys(S.days).filter(k => S.days[k] >= goal).sort();
  let best = 0, run = 0, prev = null;
  for (const k of ks) { const d = new Date(k + 'T00:00:00'); run = prev && Math.round((d - prev) / 864e5) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}
const finYear = b => new Date(b.finishedAt || b.opened || b.added).getFullYear();
const plural = (n, a, b) => n === 1 ? a : b;
function hm(secs) {
  const m = Math.round(secs / 60), h = Math.floor(m / 60), mm = m % 60;
  return h ? `${h}<small>h</small>${String(mm).padStart(2, '0')}<small>min</small>` : `${mm}<small>min</small>`;
}
function weekData() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7, out = [];
  for (let i = 0; i < 7; i++) { const x = new Date(d); x.setDate(d.getDate() - dow + i); out.push({ s: S.days[dayKey(x)] || 0, fut: x > d, now: i === dow }); }
  return out;
}

/* ---- tab Oggi ---- */
const greet = () => { const h = new Date().getHours(); return h >= 5 && h < 13 ? 'Buongiorno,' : h >= 13 && h < 18 ? 'Buon pomeriggio,' : h >= 18 && h < 23 ? 'Buonasera,' : 'Buonanotte,'; };
function gbarsHtml() {
  const goal = S.goal * 60, vals = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); vals.push(S.days[dayKey(d)] || 0); }
  const mx = Math.max(goal, ...vals, 1);
  return `<div class="gbars" role="img" aria-label="Minuti letti negli ultimi sette giorni">${vals.map((s, i) => `<i class="${i === 6 ? 'now' : s >= goal ? 'hit' : ''}" style="height:${Math.max(12, Math.round(s / mx * 100))}%"></i>`).join('')}</div>`;
}
function quoteOfDay() {
  const all = [];
  for (const b of books) for (const h of b.hl) { const t = h.text.replace(/\s+/g, ' ').trim(); if (t.length >= 30 && t.length <= 300) all.push({ b, h, t }); }
  if (!all.length) return null;
  let n = 0; for (const c of dayKey()) n = (n * 31 + c.charCodeAt(0)) % 100003;
  return all[n % all.length];
}
const miniEl = (b, sub) => `<article class="mini" data-book="${b.id}" tabindex="0" role="button" aria-label="${esc(b.title)}">${coverEl(b)}<div class="t">${esc(b.title)}</div><div class="s">${sub}</div></article>`;
function renderToday() {
  const el = $('#todayIn');
  const date = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase();
  const secs = todaySecs(), goal = S.goal * 60, mins = Math.floor(secs / 60), st = streak();
  const reading = books.filter(b => !b.finished && b.progress > 0).sort((a, b) => b.opened - a.opened);
  const cur = reading[0] || books.slice().sort((a, b) => (b.opened || b.added) - (a.opened || a.added))[0];
  let h = `<div><div class="eyebrow">${esc(date)}</div></div><h1 class="hello" style="margin-top:-12px">${greet()}<br><em>${secs >= goal ? 'obiettivo raggiunto.' : 'buona lettura.'}</em></h1>`;
  if (cur) {
    const p = Math.round(cur.progress * 100), G = gOf(cur), going = p > 0 && !cur.finished;
    h += `<article class="cont" data-book="${cur.id}" tabindex="0" role="button" aria-label="${esc(cur.title)}">${coverEl(cur)}<div class="cont-b"><div class="eyebrow crim">${going ? 'Continua a leggere' : (cur.finished ? 'Letto di recente' : 'Da cominciare')}</div><h2 class="cont-t">${esc(cur.title)}</h2><div class="cont-a">${esc(cur.author)}</div><div class="cont-f"><div class="cont-r"><span>${going ? esc(chapLabelOf(cur, G)) : fmtMin(cur.totalWords / S.wpm) + ' di lettura'}</span><span>${cur.finished ? 'Finito' : p + '%'}</span></div><div class="pbar"><i style="width:${p}%"></i></div></div></div></article>
    <button class="btn-dark" data-read="${cur.id}">${I.play}<span>${going ? 'Riprendi · pag. ' + nf(pageOf(cur, G)) : (cur.finished ? 'Rileggi' : 'Inizia a leggere')}</span></button>`;
  } else {
    h += `<div class="empty"><h2>Aggiungi il primo libro</h2><div class="muted">Trascina un file EPUB, CBR o CBZ in questa finestra, oppure scegli i file dal dispositivo.</div><div class="row"><button class="btn primary" data-add>Aggiungi libri</button><button class="btn" data-demo>Libro di esempio</button></div></div>`;
  }
  h += `<button class="goalrow" data-go="stats" aria-label="Obiettivo di lettura: apri le statistiche"><div><div class="eyebrow">Obiettivo di oggi</div><div class="goal-v">${mins} <small>di ${S.goal} minuti</small></div><div class="goal-s">${st ? st + ' ' + plural(st, 'giorno', 'giorni') + ' di fila' : 'Nessuna serie in corso'}</div></div>${gbarsHtml()}</button>`;
  const q = quoteOfDay();
  if (q) h += `<figure class="qod" data-hlopen data-b="${q.b.id}" data-s="${q.h.spine}" data-o="${q.h.start}" tabindex="0" role="button"><div class="eyebrow crim">Dai tuoi appunti</div><blockquote>${esc(q.t)}</blockquote><figcaption>${esc(q.b.title)} · ${esc(q.b.author)}</figcaption></figure>`;
  const recent = books.filter(b => b.opened && (!cur || b.id !== cur.id)).sort((a, b) => b.opened - a.opened).slice(0, 10);
  if (recent.length) h += `<div class="sec-h"><h2>Letti di recente</h2><button data-go="lib" data-sort="recent">Vedi tutti</button></div><div class="hrow">${recent.map(b => miniEl(b, b.finished ? 'Finito' : Math.round(b.progress * 100) + '%')).join('')}</div>`;
  const want = books.filter(b => status(b) === 'want' && (!cur || b.id !== cur.id)).sort((a, b) => b.added - a.added).slice(0, 10);
  if (want.length) h += `<div class="sec-h"><h2>Da leggere</h2><button data-go="lib" data-filter="want">Vedi tutti</button></div><div class="hrow">${want.map(b => miniEl(b, fmtMin(b.totalWords / S.wpm))).join('')}</div>`;
  el.innerHTML = h;
}

/* ---- tab Libreria ---- */
function visibleBooks() {
  let l = books.slice();
  const q = fold(libQuery.trim());
  if (q) l = l.filter(b => fold(b.title + ' ' + b.author).includes(q));
  if (libShelf) l = l.filter(b => b.shelves.includes(libShelf));
  if (libFilter !== 'all') l = l.filter(b => status(b) === libFilter);
  const by = {
    recent: (a, b) => (b.opened || 0) - (a.opened || 0) || b.added - a.added,
    title: (a, b) => a.title.localeCompare(b.title, 'it'),
    author: (a, b) => a.author.localeCompare(b.author, 'it') || a.title.localeCompare(b.title, 'it'),
    progress: (a, b) => b.progress - a.progress,
    added: (a, b) => b.added - a.added
  };
  return l.sort(by[S.sort] || by.recent);
}
function renderLibTab() {
  if (libShelf && !S.shelves.some(s => s.id === libShelf)) libShelf = null;
  const base = libShelf ? books.filter(b => b.shelves.includes(libShelf)) : books;
  const cnt = f => f === 'all' ? base.length : base.filter(b => status(b) === f).length;
  $('#statusTabs').innerHTML = [['all', 'Tutti'], ['read', 'In lettura'], ['want', 'Da leggere'], ['fin', 'Finiti']].map(([k, n]) => `<button class="stab" data-stab="${k}" aria-current="${libFilter === k}">${n}${cnt(k) ? `<sup>${cnt(k)}</sup>` : ''}</button>`).join('');
  $('#shelfChips').innerHTML = S.shelves.map(s => `<button class="chip ${libShelf === s.id ? 'on' : ''}" data-shelf="${s.id}" aria-pressed="${libShelf === s.id}">${esc(s.name)}</button>`).join('') + `<button class="chip dash" data-newshelf>+ Raccolta</button>`;
  $('#shelfTools').innerHTML = libShelf ? `<button class="chip sm" data-renshelf>Rinomina</button><button class="chip sm" data-delshelf>Elimina</button>` : '';
  const l = visibleBooks(), g = $('#grid');
  g.className = 'grid' + (S.libView === 'list' ? ' list' : '');
  $('#countLbl').textContent = l.length + (l.length === 1 ? ' libro' : ' libri');
  g.innerHTML = l.map(b => {
    const p = Math.round(b.progress * 100);
    const lbl = b.finished ? '<span class="badge-fin">Finito</span>' : (p === 0 ? 'Nuovo' : p + '%' + (S.libView === 'list' ? ' · ' + fmtMin(bookLeftMin(b)) + ' alla fine' : ''));
    return `<article class="card" data-book="${b.id}" tabindex="0" role="button" aria-label="${esc(b.title)}, ${esc(b.author)}">${coverEl(b)}<div class="meta"><div class="t">${esc(b.title)}</div>${S.libView === 'list' ? `<div class="a">${esc(b.author)}</div>` : ''}<div class="st"><span>${lbl}</span><button class="ib sm mbtn" data-menu="${b.id}" aria-label="Opzioni per ${esc(b.title)}">${I.more}</button></div></div></article>`;
  }).join('');
  const em = $('#emptyMsg');
  em.hidden = l.length > 0;
  if (!l.length) {
    em.innerHTML = books.length ? `<h2>Nessun risultato</h2><div class="muted">Prova con un altro titolo, uno stato diverso o un'altra raccolta.</div>` : `<h2>La libreria è vuota</h2><div class="muted">Aggiungi un EPUB o un fumetto CBR/CBZ oppure parti dal libro di esempio.</div><div class="row"><button class="btn primary" data-add>Aggiungi libri</button><button class="btn" data-demo>Libro di esempio</button></div>`;
  }
  $('#btnView').innerHTML = S.libView === 'list' ? I.grid : I.rows;
  $('#btnView').setAttribute('aria-label', S.libView === 'list' ? 'Mostra le copertine' : 'Mostra l’elenco');
  $('#sortSel').value = S.sort;
}

/* ---- tab Cerca: libri e appunti di tutta la libreria ---- */
function hiText(text, q, win) {
  text = text.replace(/\s+/g, ' ').trim();
  const f = fold(text), fq = fold(q.trim()), i = fq ? f.indexOf(fq) : -1;
  if (i < 0) return esc(win && text.length > win ? text.slice(0, win) + '…' : text);
  let a = 0, b = text.length;
  if (win && text.length > win) { a = Math.max(0, i - Math.floor(win / 3)); b = Math.min(text.length, a + win); }
  return (a ? '…' : '') + esc(text.slice(a, i)) + '<mark>' + esc(text.slice(i, i + fq.length)) + '</mark>' + esc(text.slice(i + fq.length, b)) + (b < text.length ? '…' : '');
}
const hlColor = h => h.color === 'sottolinea' ? 'var(--accent)' : HLC[h.color];
function renderSearch() {
  const out = $('#srRes'), q = gQuery.trim();
  if (q.length < 2) {
    const nh = books.reduce((a, b) => a + b.hl.length, 0), nn = books.reduce((a, b) => a + b.hl.filter(h => h.note).length, 0), nb = books.reduce((a, b) => a + b.bookmarks.length, 0);
    out.innerHTML = `<p class="lead">Cerca per titolo o autore, ma anche tra le frasi che hai evidenziato e le note che hai scritto in tutti i libri.</p>
      <div class="facts"><div class="fact"><b>${nf(nh)}</b><span>${plural(nh, 'evidenziazione', 'evidenziazioni')}</span></div><div class="fact"><b>${nf(nn)}</b><span>${plural(nn, 'nota', 'note')}</span></div><div class="fact"><b>${nf(nb)}</b><span>${plural(nb, 'segnalibro', 'segnalibri')}</span></div></div>
      ${S.recentQ.length ? `<div class="sr-sec"><div class="eyebrow">Ricerche recenti</div><div class="chips wrapchips">${S.recentQ.map(x => `<button class="chip" data-rq="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>` : ''}`;
    return;
  }
  const fq = fold(q);
  const bk = books.filter(b => fold(b.title + ' ' + b.author).includes(fq));
  const hits = [];
  for (const b of books) {
    for (const h of b.hl) if (fold(h.text + ' ' + (h.note || '')).includes(fq)) hits.push({ b, h });
    for (const m of b.bookmarks) if (fold(m.label).includes(fq)) hits.push({ b, m });
  }
  let h = '';
  if (bk.length) h += `<div class="sr-sec"><div class="eyebrow">Libri · ${bk.length}</div>${bk.map(b => `<article class="rowbk" data-book="${b.id}" tabindex="0" role="button">${coverEl(b)}<div><div class="t">${hiText(b.title, q)}</div><div class="a">${hiText(b.author, q)}</div></div></article>`).join('')}</div>`;
  if (hits.length) h += `<div class="sr-sec"><div class="eyebrow">Appunti · ${hits.length}</div>${hits.slice(0, 80).map(x => {
    const where = esc(x.b.title) + ' · ' + esc(tocLabelOf(x.b, (x.h || x.m).spine, x.h ? x.h.start : x.m.off));
    if (x.h) return `<div class="hit" data-hlopen data-b="${x.b.id}" data-s="${x.h.spine}" data-o="${x.h.start}" style="--c:${hlColor(x.h)}" tabindex="0" role="button"><q>${hiText(x.h.text, q, 240)}</q>${x.h.note ? `<div class="n">${hiText(x.h.note, q, 200)}</div>` : ''}<div class="w">${where}</div></div>`;
    return `<div class="hit" data-hlopen data-b="${x.b.id}" data-s="${x.m.spine}" data-o="${x.m.off}" tabindex="0" role="button"><q>${hiText(x.m.label, q, 200)}</q><div class="w">Segnalibro · ${where}</div></div>`;
  }).join('')}</div>`;
  out.innerHTML = h || `<div class="dempty">Nessun risultato per «${esc(q)}».</div>`;
}
function rememberQuery() {
  const q = gQuery.trim();
  if (q.length < 2) return;
  S.recentQ = [q, ...S.recentQ.filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 6); saveS();
}

/* ---- tab Statistiche ---- */
function heatHtml() {
  const goal = S.goal * 60, today = new Date(); today.setHours(0, 0, 0, 0);
  const dow = (today.getDay() + 6) % 7, start = new Date(today); start.setDate(today.getDate() - dow - 52 * 7);
  let cells = '', months = '', lastM = -1, total = 0;
  for (let w = 0; w < 53; w++) {
    const ws = new Date(start); ws.setDate(start.getDate() + w * 7);
    const m = ws.getMonth();
    months += `<span>${m !== lastM && (w > 0 || ws.getDate() <= 7) ? ws.toLocaleDateString('it-IT', { month: 'short' }).replace('.', '') : ''}</span>`; lastM = m;
    for (let d = 0; d < 7; d++) {
      const x = new Date(ws); x.setDate(ws.getDate() + d);
      if (x > today) { cells += '<i class="fut"></i>'; continue; }
      const s = S.days[dayKey(x)] || 0; total += s;
      const lv = s <= 0 ? 0 : s < goal * .25 ? 1 : s < goal * .6 ? 2 : s < goal ? 3 : 4;
      cells += `<i class="${lv ? 'l' + lv : ''}${x.getTime() === today.getTime() ? ' today' : ''}" title="${x.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}: ${Math.round(s / 60)} min"></i>`;
    }
  }
  return { total, html: `<div class="heat"><div class="heat-m">${months}</div><div class="heat-g" role="img" aria-label="Giorni di lettura dell’ultimo anno">${cells}</div></div>` };
}
function renderStats() {
  const el = $('#statsIn'), yr = new Date().getFullYear();
  const wk = weekData(), wkSecs = wk.reduce((a, d) => a + d.s, 0), mx = Math.max(S.goal * 60, ...wk.map(d => d.s), 1), goal = S.goal * 60;
  const st = streak(), best = bestStreak(), fin = books.filter(b => b.finished && finYear(b) === yr);
  const heat = heatHtml(), tot = Object.values(S.days).reduce((a, b) => a + b, 0);
  let sSecs = 0, sN = 0; for (const k in S.sess) { sSecs += S.days[k] || 0; sN += S.sess[k]; }
  const avg = sN ? Math.max(1, Math.round(sSecs / sN / 60)) : null;
  const hrs = heat.total / 3600, hrsTxt = hrs < 10 ? String(Math.round(hrs * 10) / 10).replace('.', ',') : String(Math.round(hrs));
  el.innerHTML = `<div><div class="eyebrow">Statistiche</div></div><h1 class="pg-title" style="margin-top:-12px">Il tuo <em>${yr}</em></h1>
  <div class="sgrid">
    <div class="scard dark"><div class="eyebrow">Questa settimana</div><div class="big">${hm(wkSecs)}</div>
      <div class="wk" role="img" aria-label="Minuti letti in questa settimana">${wk.map((d, i) => `<div><i class="${d.fut ? 'fut' : d.now ? 'now' : d.s >= goal ? 'hit' : ''}" style="height:${d.fut ? 6 : Math.max(8, Math.round(d.s / mx * 100))}%"></i>${'LMMGVSD'[i]}</div>`).join('')}</div></div>
    <div class="scard">${ic('<path d="M12 3c.6 3.2-3.2 4.8-3.2 8.4a3.2 3.2 0 0 0 6.4 0c0-1.1-.4-2-1-2.8 2.7 1.1 4.3 3.5 4.3 6A6.5 6.5 0 0 1 12 21.5 6.5 6.5 0 0 1 5.5 15c0-5.2 4.3-7 6.5-12z"/>', 20).replace('<svg ', '<svg class="flame" ')}<div class="big" style="margin-top:6px">${st}</div><div class="cap muted">${plural(st, 'giorno', 'giorni')} di fila</div></div>
    <div class="scard grn"><div class="big">${fin.length}</div><div class="cap">${plural(fin.length, 'libro finito', 'libri finiti')}</div></div>
  </div>
  <div class="sec-h"><h2>Un anno di letture</h2><span class="muted" style="font-size:14px">${hrsTxt} ${hrs === 1 ? 'ora' : 'ore'}</span></div>
  <div class="heatwrap" id="heatWrap">${heat.html}</div>
  <div class="heat-lg" aria-hidden="true">meno <i style="background:var(--heat0)"></i><i style="background:var(--heat1)"></i><i style="background:var(--heat2)"></i><i style="background:var(--heat3)"></i><i style="background:var(--heat4)"></i> più</div>
  <div class="pair"><div class="scard"><div class="eyebrow">Ritmo</div><div class="big">${nf(S.wpm)} <small>parole/min</small></div></div><div class="scard"><div class="eyebrow">Sessione media</div><div class="big">${avg == null ? '—' : avg} ${avg == null ? '' : '<small>min</small>'}</div></div></div>
  <div class="pair"><div class="scard"><div class="eyebrow">Serie record</div><div class="big">${best} <small>${plural(best, 'giorno', 'giorni')}</small></div></div><div class="scard"><div class="eyebrow">In totale</div><div class="big">${tot >= 3600 ? String(Math.round(tot / 360) / 10).replace('.', ',') + ' <small>ore</small>' : Math.round(tot / 60) + ' <small>min</small>'}</div></div></div>
  ${fin.length ? `<div class="sec-h"><h2>Finiti nel ${yr}</h2></div><div class="hrow">${fin.sort((a, b) => (b.finishedAt || b.opened) - (a.finishedAt || a.opened)).map(b => miniEl(b, esc(b.author))).join('')}</div>` : ''}
  <div class="scard goalcard"><label for="goalR"><span>Obiettivo giornaliero</span><b id="goalV">${S.goal} min</b></label><input type="range" class="sl" id="goalR" min="5" max="180" step="5" value="${S.goal}" style="--p:${(S.goal - 5) / 175 * 100}%"><p class="muted" style="margin:0;font-size:13px">Il tempo conta solo mentre un libro è aperto e stai leggendo. La serie cresce per ogni giorno in cui raggiungi l’obiettivo.</p></div>
  <div class="sec-h"><h2>Dati e backup</h2></div>
  <div class="scard bkcard"><p class="muted" style="margin:0;font-size:13px">Salva in un unico file impostazioni, statistiche, progressi, segnalibri, evidenziazioni e note (con gli EPUB, se vuoi), e rimettili quando serve.</p><div class="row"><button class="btn primary" id="bkExp">Esporta</button><button class="btn" id="bkImp">Importa</button></div></div>`;
  $('#bkExp').onclick = exportSheet;
  $('#bkImp').onclick = () => $('#bkFile').click();
  $('#goalR').oninput = e => { S.goal = +e.target.value; e.target.style.setProperty('--p', (S.goal - 5) / 175 * 100 + '%'); $('#goalV').textContent = S.goal + ' min'; saveS(); };
  $('#goalR').onchange = () => renderStats();
  const hw = $('#heatWrap'); hw.scrollLeft = hw.scrollWidth;
}

/* ---- navigazione tra schede ---- */
function renderActive() {
  if (curTab === 'today') renderToday();
  else if (curTab === 'lib') renderLibTab();
  else if (curTab === 'search') renderSearch();
  else renderStats();
}
function renderLibrary() {
  renderActive();
  if (!$('#bookpage').hidden && curBookId) renderBookPage(true);
}
function setTab(t, o) {
  o = o || {};
  curTab = t;
  if (o.sort) { S.sort = o.sort; saveS(); }
  if (t === 'lib' && (o.sort || o.filter)) { libFilter = o.filter || 'all'; libShelf = null; libQuery = ''; $('#libSearch').value = ''; }
  const map = { today: '#pgToday', lib: '#pgLib', search: '#pgSearch', stats: '#pgStats' };
  Object.entries(map).forEach(([k, sel]) => { $(sel).hidden = k !== t; });
  $$('#tabbar .tb').forEach(b => b.setAttribute('aria-current', b.dataset.go === t ? 'true' : 'false'));
  renderActive();
  const sc = $(map[t] + ' .pg-scroll'); if (sc && (o.sort || o.filter)) sc.scrollTop = 0;
  if (t === 'search' && !matchMedia('(pointer:coarse)').matches) setTimeout(() => $('#gSearch').focus(), 60);
}

/* ---- scheda libro ---- */
function tocParts(t, i) {
  const m = /^((?:cap(?:itolo|\.)?|parte|libro|canto|sezione|atto|chapter|part)\s+(?:[IVXLCDM]+|\d+|[a-zà-ú]+))\b[\s.:—–\-]*(.*)$/i.exec(t.label.trim());
  if (m && m[2]) return { eb: m[1].toUpperCase(), t: m[2] };
  return { eb: String(i + 1).padStart(2, '0'), t: t.label };
}
function openBook(id) {
  const b = books.find(x => x.id === id); if (!b) return;
  curBookId = id; bpTab = 'toc';
  renderBookPage();
  const bp = $('#bookpage'); bp.hidden = false;
  const sc = $('.bp-scroll', bp); if (sc) sc.scrollTop = 0;
}
function closeBook() {
  $('#bookpage').hidden = true; curBookId = null; renderActive();
}
function renderBookPage(keep) {
  const b = books.find(x => x.id === curBookId), bp = $('#bookpage');
  if (!b) { bp.hidden = true; return; }
  const old = keep && $('.bp-scroll', bp) ? $('.bp-scroll', bp).scrollTop : 0;
  const p = Math.round(b.progress * 100), G = gOf(b), k = chapAt(b, G), going = p > 0 && !b.finished;
  const nChap = b.toc.length;
  bp.innerHTML = `<header class="bp-top"><button class="ib" data-bpback aria-label="Indietro">${I.back}</button><button class="ib" data-menu="${b.id}" aria-label="Altro">${I.more}</button></header>
  <div class="bp-scroll"><div class="bp-in">
    <div class="bp-cover">${coverEl(b)}</div>
    <div class="bp-h"><h1 class="bp-t">${esc(b.title)}</h1><div class="bp-a">${esc(b.author)}</div></div>
    <div class="bp-stats"><div><b>${nf(totalPages(b))}</b><span>pagine</span></div><div><b>${hm(b.totalWords / S.wpm * 60).replace(/<small>h<\/small>/, '<small>&#8239;h&#8239;</small>').replace(/<small>min<\/small>/, '<small>&#8239;min</small>')}</b><span>di lettura</span></div><div><b>${k >= 0 && going ? k + 1 : 0}<small>/${nChap}</small></b><span>capitoli</span></div></div>
    <div class="bp-act"><button class="btn-dark" data-read="${b.id}">${I.play}<span>${going ? 'Continua a leggere' : (b.finished ? 'Rileggi' : 'Inizia a leggere')}</span></button><button class="rb" data-shelves aria-label="Raccolte">${I.mark}</button><button class="rb" data-bpshare aria-label="Condividi note e citazioni">${I.share}</button></div>
    ${going ? `<div class="bp-note">${p}% letto · mancano ${fmtMin(bookLeftMin(b))}</div>` : (b.finished ? `<div class="bp-note">Libro finito · ${fmtMin((b.readSecs || 0) / 60)} di lettura</div>` : '')}
    <nav class="bp-tabs" role="tablist">${[['toc', 'Indice', 0], ['notes', 'Note', b.hl.length], ['marks', 'Segnalibri', b.bookmarks.length], ['info', 'Info', 0]].map(([id, n, c]) => `<button class="stab" role="tab" data-bptab="${id}" aria-current="${bpTab === id}">${n}${c ? `<sup>${c}</sup>` : ''}</button>`).join('')}</nav>
    <div id="bpBody"></div>
  </div></div>`;
  renderBpBody(b);
  if (old) $('.bp-scroll', bp).scrollTop = old;
}
function renderBpBody(b) {
  b = b || books.find(x => x.id === curBookId); if (!b) return;
  const body = $('#bpBody'), G = gOf(b), cur = chapAt(b, G);
  if (bpTab === 'toc') {
    body.innerHTML = b.toc.map((t, i) => { const q = tocParts(t, i); return `<button class="toc-r ${i === cur && b.progress > 0 ? 'cur' : ''}" data-bptoc="${i}"><span class="eb">${esc(q.eb)}</span><span class="tt">${esc(q.t)}</span><span class="pg">${nf(Math.min(totalPages(b), Math.floor(t.g / cppOf(b)) + 1))}</span></button>`; }).join('') || '<div class="dempty">Questo libro non ha un indice.</div>';
  } else if (bpTab === 'notes') {
    const l = b.hl.slice().sort((x, y) => x.spine - y.spine || x.start - y.start);
    body.innerHTML = l.length ? `<div class="dtool" style="padding:0 0 4px"><button class="chip sm" data-bpcopy>Copia tutto</button></div>` + l.map(h => `<div class="bpq" style="--c:${hlColor(h)}"><q data-hlopen data-b="${b.id}" data-s="${h.spine}" data-o="${h.start}">${esc(h.text.replace(/\s+/g, ' ').trim())}</q>${h.note ? `<div class="n" data-hlopen data-b="${b.id}" data-s="${h.spine}" data-o="${h.start}">${esc(h.note)}</div>` : ''}<div class="f"><span>${esc(tocLabelOf(b, h.spine, h.start))}</span><button class="chip sm" data-qshare="${h.id}">Condividi</button></div></div>`).join('') : '<div class="dempty">Nessuna evidenziazione.<br>Mentre leggi, seleziona del testo per evidenziarlo o aggiungere una nota.</div>';
  } else if (bpTab === 'marks') {
    const l = b.bookmarks.slice().sort((x, y) => x.spine - y.spine || x.off - y.off);
    body.innerHTML = l.length ? l.map(m => `<div class="bpq"><q data-hlopen data-b="${b.id}" data-s="${m.spine}" data-o="${m.off}">${esc(m.label)}</q><div class="f"><span>${esc(tocLabelOf(b, m.spine, m.off))}</span></div></div>`).join('') : '<div class="dempty">Nessun segnalibro.<br>Mentre leggi, tocca il segnalibro in alto per segnare la pagina.</div>';
  } else {
    body.innerHTML = `${b.desc ? `<p class="bp-desc">${esc(b.desc)}</p>` : ''}<dl class="kv"><dt>Letto</dt><dd>${b.finished ? 100 : Math.round(b.progress * 100)}%</dd><dt>Tempo dedicato</dt><dd>${fmtMin((b.readSecs || 0) / 60)}</dd><dt>Lunghezza</dt><dd>${nf(b.totalWords)} parole</dd>${b.series ? `<dt>Serie</dt><dd>${esc(b.series)}</dd>` : ''}${b.publisher ? `<dt>Editore</dt><dd>${esc(b.publisher)}</dd>` : ''}${b.date ? `<dt>Data</dt><dd>${esc(b.date)}</dd>` : ''}<dt>Lingua</dt><dd>${esc(b.lang || '—')}</dd><dt>File</dt><dd>${(b.size / 1048576).toFixed(1).replace('.', ',')} MB</dd></dl>`;
  }
}
async function shareText(text, title) {
  if (navigator.share) { try { await navigator.share({ title, text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  copyText(text);
}

/* ---- citazione come immagine ---- */
const QSTY = [{ n: 'Carta', bg: '#f6f0e4', ink: '#231b14', acc: '#b5432a', mut: '#85796a' }, { n: 'Bosco', bg: '#2e4b3f', ink: '#f3ead8', acc: '#e9a58f', mut: '#b7c5ba' }, { n: 'Notte', bg: '#1f1a15', ink: '#efe6d6', acc: '#e0694c', mut: '#a1937f' }];
async function drawQuote(cv, text, rec, sty) {
  try { await Promise.race([document.fonts.load("italic 400 60px 'Crimson Pro'"), sleep(1200)]); } catch (e) { /* font di ripiego */ }
  const W = 1080, H = 1350, c = cv.getContext('2d'), P = QSTY[sty];
  cv.width = W; cv.height = H;
  const serif = "'Crimson Pro','Iowan Old Style',Georgia,serif", sans = "Inter,system-ui,sans-serif";
  c.fillStyle = P.bg; c.fillRect(0, 0, W, H);
  c.fillStyle = P.acc; c.font = `400 34px ${sans}`; c.textAlign = 'center'; c.fillText('✦   ✦   ✦', W / 2, 150);
  const t = text.replace(/\s+/g, ' ').trim(), L = t.length;
  const size = L < 110 ? 74 : L < 200 ? 62 : L < 320 ? 52 : 44, lh = size * 1.32, maxW = W - 220;
  c.font = `italic 400 ${size}px ${serif}`; c.textAlign = 'left';
  const words = t.split(' '), lines = []; let line = '';
  for (const w of words) { const test = line ? line + ' ' + w : w; if (c.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test; }
  if (line) lines.push(line);
  const maxL = Math.floor((H - 560) / lh); if (lines.length > maxL) { lines.length = maxL; lines[maxL - 1] = lines[maxL - 1].replace(/[\s,.;:]*$/, '') + '…'; }
  const blockH = lines.length * lh; let y = Math.max(300, (H - 120 - blockH) / 2 + 40);
  c.fillStyle = P.acc; c.font = `400 200px ${serif}`; c.fillText('“', 96, y + 10);
  c.fillStyle = P.ink; c.font = `italic 400 ${size}px ${serif}`;
  y += 70; for (const ln of lines) { c.fillText(ln, 110, y); y += lh; }
  c.fillStyle = P.mut; c.fillRect(110, H - 230, 72, 3);
  c.fillStyle = P.ink; c.font = `500 40px ${serif}`; c.fillText(rec.title.length > 38 ? rec.title.slice(0, 37) + '…' : rec.title, 110, H - 170);
  c.fillStyle = P.mut; c.font = `600 22px ${sans}`; c.fillText(rec.author.toUpperCase().slice(0, 44), 110, H - 124);
  c.textAlign = 'right'; c.fillText('GOREAD', W - 110, H - 124);
}
function quoteSheet(text, rec) {
  let sty = 0;
  const s = openSheet('Condividi citazione', `<canvas class="qcv" id="qcv"></canvas><div class="seg" id="qSty">${QSTY.map((q, i) => `<button data-i="${i}" aria-pressed="${i === 0}">${q.n}</button>`).join('')}</div><div class="row end"><button class="btn" data-qc>Copia testo</button><button class="btn primary" data-qs>${navigator.canShare ? 'Condividi' : 'Salva immagine'}</button></div>`);
  const cv = $('#qcv', s), draw = () => drawQuote(cv, text, rec, sty);
  draw();
  $('#qSty', s).onclick = e => { const b = e.target.closest('button'); if (!b) return; sty = +b.dataset.i; $$('#qSty button', s).forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); };
  $('[data-qc]', s).onclick = () => copyText('«' + text.replace(/\s+/g, ' ').trim() + '»\n— ' + rec.title + ', ' + rec.author);
  $('[data-qs]', s).onclick = () => cv.toBlob(async blob => {
    if (!blob) return;
    const f = new File([blob], 'citazione.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: rec.title }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'citazione.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
}

/* ---- importazione ---- */
async function shrinkCover(blob) {
  if (!blob || blob.type === 'image/svg+xml' || blob.size < 350000) return blob;
  try {
    const u = URL.createObjectURL(blob);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
    const w = 420, h = Math.round(img.height * w / img.width);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(u);
    return await new Promise(r => c.toBlob(b => r(b || blob), 'image/jpeg', 0.86));
  } catch (e) { return blob; }
}
function niceErr(e) {
  const m = String((e && e.message) || e);
  if (e && e.plain) return m;
  if (/central directory|corrupt|zip|signature/i.test(m)) return 'il file non sembra un EPUB valido o è incompleto. Se è su iCloud, scaricalo prima sul dispositivo.';
  return m;
}
async function readBuf(file) {
  let buf;
  if (file.arrayBuffer) buf = await file.arrayBuffer();
  else buf = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsArrayBuffer(file); });
  if (!buf.byteLength) throw new Error('il file è vuoto. Se è su iCloud, scaricalo prima sul dispositivo.');
  const u = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (!(u[0] === 0x50 && u[1] === 0x4b)) {
    /* alcuni file hanno byte superflui prima dell'archivio zip */
    const all = new Uint8Array(buf), lim = Math.min(all.length - 4, 65536);
    for (let i = 1; i < lim; i++) if (all[i] === 0x50 && all[i + 1] === 0x4b && all[i + 2] === 3 && all[i + 3] === 4) return buf.slice(i);
    throw new Error('questo file non è un EPUB (non è un archivio zip).');
  }
  return buf;
}
async function importOne(buf) {
  const book = await EPUB.load(buf);
  const n = book.spine.length, chars = [], words = [], chapters = [];
  for (let i = 0; i < n; i++) {
    const ch = await book.chapter(i, { light: true });
    chars.push(ch.chars); words.push(ch.words); chapters.push(ch);
    if (i % 3 === 2) await sleep(0);
  }
  let toc = book.toc.map(t => ({ label: t.label, spine: t.spine, level: t.level, off: book.anchorOffset(chapters[t.spine].root, t.frag) }));
  if (!toc.length) {
    toc = chapters.map((ch, i) => {
      if (ch.chars < 300) return null;
      const h = ch.root.querySelector('h1,h2,h3');
      return { label: (h && h.textContent.replace(/\s+/g, ' ').trim()) || ('Sezione ' + (i + 1)), spine: i, level: 0, off: 0 };
    }).filter(Boolean);
    if (!toc.length) toc = [{ label: book.meta.title, spine: 0, level: 0, off: 0 }];
  }
  const totalChars = chars.reduce((a, b) => a + b, 0), totalWords = words.reduce((a, b) => a + b, 0);
  if (totalChars < 50) throw new Error('Il libro non contiene testo leggibile (potrebbe essere a layout fisso o protetto).');
  const cover = await shrinkCover(await book.cover());
  const rec = prep({
    id: uid(), title: book.meta.title, author: book.meta.authors.join(', ') || 'Autore sconosciuto', lang: book.meta.lang || 'it',
    desc: book.meta.desc, publisher: book.meta.publisher, date: book.meta.date, series: book.meta.series, cover, size: buf.byteLength,
    added: Date.now(), opened: 0, spineChars: chars, spineWords: words, totalChars, totalWords, toc,
    pos: { spine: 0, off: 0 }, progress: 0, readSecs: 0, finished: false, shelves: [], bookmarks: [], hl: []
  });
  book.dispose();
  if (books.some(b => b.title === rec.title && b.author === rec.author && b.size === rec.size)) return 'dup';
  await DB.putFile(rec.id, buf);
  await DB.put(rec);
  books.push(rec);
  return rec;
}
async function importFiles(files) {
  const list = [...files].filter(f => /\.epub$/i.test(f.name) || f.type === 'application/epub+zip' || COMIC.isComicFile(f));
  if (!list.length) { toast('Scegli file EPUB, CBR o CBZ'); return; }
  let ok = 0, dup = 0;
  for (const f of list) {
    try { const r = COMIC.isComicFile(f) ? await COMIC.importOne(f) : await importOne(await readBuf(f)); if (r === 'dup') dup++; else ok++; }
    catch (e) { console.error(e); toast(`Non riesco ad aprire «${f.name}»: ${niceErr(e)}`, 6500); await sleep(2500); }
  }
  renderLibrary();
}
async function addDemo() {
  try { const r = await importOne(await EPUB.demo()); }
  catch (e) { console.error(e); }
  S.demoDone = true; saveS(); renderLibrary();
}

/* ---- azioni sui libri ---- */
function notesText(rec) {
  const lab = (spine, off) => { const g = rec.cum[spine] + off; let k = -1; rec.toc.forEach((t, i) => { if (t.g <= g + 2) k = i; }); return k < 0 ? '' : rec.toc[k].label; };
  const hl = rec.hl.slice().sort((a, b) => a.spine - b.spine || a.start - b.start);
  const bm = rec.bookmarks.slice().sort((a, b) => a.spine - b.spine || a.off - b.off);
  let o = `${rec.title}\n${rec.author}\n`;
  if (hl.length) o += '\nEVIDENZIAZIONI E NOTE\n' + hl.map(h => `\n«${h.text.replace(/\s+/g, ' ').trim()}»\n${lab(h.spine, h.start)}${h.note ? '\nNota: ' + h.note : ''}`).join('\n');
  if (bm.length) o += '\n\nSEGNALIBRI\n' + bm.map(b => `- ${lab(b.spine, b.off)}: ${b.label}`).join('\n');
  return o;
}
function infoSheet(b) {
  const p = Math.round(b.progress * 100);
  const s = openSheet('Informazioni', `<div class="info-head">${coverEl(b)}<div><h3 style="font:600 22px/1.15 var(--display)">${esc(b.title)}</h3><div class="muted">${esc(b.author)}</div>${b.series ? `<div class="muted">${esc(b.series)}</div>` : ''}</div></div>
    ${b.desc ? `<p style="margin:0;max-height:140px;overflow:auto">${esc(b.desc)}</p>` : ''}
    <div class="stat-grid"><div><span>Letto</span><b class="big">${b.finished ? 100 : p}%</b></div><div><span>Alla fine</span><b>${b.finished ? '—' : fmtMin(bookLeftMin(b))}</b></div><div><span>Tempo dedicato</span><b>${fmtMin((b.readSecs || 0) / 60)}</b></div></div>
    <dl class="kv"><dt>Lunghezza</dt><dd>${nf(b.totalWords)} parole · circa ${fmtMin(b.totalWords / S.wpm)} di lettura</dd><dt>Evidenziazioni</dt><dd>${b.hl.length}</dd><dt>Segnalibri</dt><dd>${b.bookmarks.length}</dd>${b.publisher ? `<dt>Editore</dt><dd>${esc(b.publisher)}</dd>` : ''}${b.date ? `<dt>Data</dt><dd>${esc(b.date)}</dd>` : ''}<dt>Lingua</dt><dd>${esc(b.lang || '—')}</dd><dt>File</dt><dd>${(b.size / 1048576).toFixed(1).replace('.', ',')} MB</dd></dl>
    <div class="row end">${(b.hl.length || b.bookmarks.length) ? '<button class="btn" data-cp>Copia note e segnalibri</button>' : ''}${$('#reader').hidden ? '<button class="btn primary" data-go>Apri</button>' : ''}</div>`);
  const cp = $('[data-cp]', s); if (cp) cp.onclick = () => copyText(notesText(b));
  const go = $('[data-go]', s); if (go) go.onclick = () => { s.close(); openReader(b.id); };
}
async function setFinished(b, v) {
  b.finished = v;
  if (!v && b.progress >= 0.97) { b.progress = 0; b.pos = { spine: 0, off: 0 }; }
  if (v) b.progress = 1;
  await DB.put(b);
}
function shelvesSheet(b) {
  const draw = () => S.shelves.length ? S.shelves.map(s => `<label class="chk"><input type="checkbox" data-sh="${s.id}" ${b.shelves.includes(s.id) ? 'checked' : ''}><span>${esc(s.name)}</span></label>`).join('') : '<p class="muted" style="margin:0">Non hai ancora creato raccolte.</p>';
  const s = openSheet('Raccolte', `<div id="shList">${draw()}</div><button class="btn" data-new>Nuova raccolta…</button>`);
  const bind = () => $$('[data-sh]', s).forEach(c => c.onchange = async () => {
    b.shelves = c.checked ? [...new Set([...b.shelves, c.dataset.sh])] : b.shelves.filter(x => x !== c.dataset.sh);
    await DB.put(b); renderLibrary();
  });
  bind();
  $('[data-new]', s).onclick = async () => {
    const n = await textDlg('Nuova raccolta', '', 'Nome della raccolta');
    if (n && n.trim()) { const sh = { id: uid(), name: n.trim() }; S.shelves.push(sh); b.shelves.push(sh.id); saveS(); await DB.put(b); s.close(); renderLibrary(); }
  };
}
function bookMenu(id) {
  const b = books.find(x => x.id === id); if (!b) return;
  const s = openSheet(b.title, `<div class="menu"><button data-a="open">Apri</button><button data-a="info">Informazioni</button><button data-a="fin">${b.finished ? 'Segna come non letto' : 'Segna come finito'}</button><button data-a="sh">Raccolte…</button><button data-a="del" class="dng">Elimina dalla libreria</button></div>`);
  s.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    const k = a.dataset.a; s.close();
    if (k === 'open') openReader(id);
    else if (k === 'info') infoSheet(b);
    else if (k === 'fin') { await setFinished(b, !b.finished); renderLibrary(); }
    else if (k === 'sh') shelvesSheet(b);
    else if (k === 'del') {
      if (await confirmDlg('Eliminare il libro?', `«${b.title}» verrà rimosso insieme a note, evidenziazioni e segnalibri.`, 'Elimina', true)) {
        await DB.del(id); books = books.filter(x => x.id !== id);
        if (coverUrls.has(id)) { URL.revokeObjectURL(coverUrls.get(id)); coverUrls.delete(id); }
        if (curBookId === id) closeBook();
        renderLibrary(); toast('Libro eliminato');
      }
    }
  });
}
function statsSheet() {
  const secs = todaySecs(), total = Object.values(S.days).reduce((a, b) => a + b, 0), st = streak();
  const s = openSheet('Statistiche di lettura', `<div class="stat-grid"><div><span>Oggi</span><b class="big">${Math.floor(secs / 60)}<small style="font-size:14px"> min</small></b></div><div><span>Serie</span><b class="big">${st}<small style="font-size:14px"> gg</small></b></div><div><span>In totale</span><b class="big">${Math.round(total / 3600 * 10) / 10 ? String(Math.round(total / 360) / 10).replace('.', ',') : '0'}<small style="font-size:14px"> h</small></b></div></div>
    <div><div class="sect" style="margin-bottom:8px">Ultimi sette giorni</div>${gbarsHtml()}</div>
    <div class="rng"><label><span>Obiettivo giornaliero</span><span id="goalV">${S.goal} min</span></label><input type="range" id="goalR" min="5" max="180" step="5" value="${S.goal}"></div>
    <p class="muted" style="margin:0;font-size:13px">Il tempo conta solo mentre un libro è aperto e stai leggendo. La serie cresce per ogni giorno in cui raggiungi l’obiettivo.</p>`);
  $('#goalR', s).oninput = e => { S.goal = +e.target.value; $('#goalV', s).textContent = S.goal + ' min'; saveS(); };
}
/* ---- eventi della libreria, delle schede e della scheda libro ---- */
let lpT = null, lpDone = false;
function buildTabbar() {
  const tabs = [['today', 'Oggi', I.home], ['lib', 'Libreria', I.shelf], ['search', 'Cerca', I.search], ['stats', 'Statistiche', I.stats]];
  $('#tabbar').innerHTML = tabs.map(([k, n, i]) => `<button class="tb" data-go="${k}" aria-current="${k === curTab}">${i}<span>${n}</span>${hapLabel()}</button>`).join('');
}
async function newShelfDlg() {
  const n = await textDlg('Nuova raccolta', '', 'Nome della raccolta');
  if (n && n.trim()) { const sh = { id: uid(), name: n.trim() }; S.shelves.push(sh); saveS(); return sh; }
  return null;
}
async function onAction(e) {
  if (lpDone) { lpDone = false; return; }
  const t = e.target; let el;
  if ((el = t.closest('[data-menu]'))) { e.stopPropagation(); bookMenu(el.dataset.menu); return; }
  if ((el = t.closest('[data-read]'))) { openReader(el.dataset.read); return; }
  if ((el = t.closest('[data-go]'))) { if (el.closest('#tabbar')) haptic('tap'); setTab(el.dataset.go, { sort: el.dataset.sort, filter: el.dataset.filter }); return; }
  if ((el = t.closest('[data-stab]'))) { libFilter = el.dataset.stab; renderLibTab(); return; }
  if ((el = t.closest('[data-shelf]'))) { libShelf = libShelf === el.dataset.shelf ? null : el.dataset.shelf; renderLibTab(); return; }
  if (t.closest('[data-add]')) { $('#fileIn').click(); return; }
  if (t.closest('[data-demo]')) { addDemo(); return; }
  if (t.closest('[data-newshelf]')) { const sh = await newShelfDlg(); if (sh) { libShelf = sh.id; renderLibTab(); } return; }
  if (t.closest('[data-renshelf]')) {
    const sh = S.shelves.find(s => s.id === libShelf);
    const n = sh && await textDlg('Rinomina raccolta', sh.name, 'Nome della raccolta');
    if (n && n.trim()) { sh.name = n.trim(); saveS(); renderLibTab(); }
    return;
  }
  if (t.closest('[data-delshelf]')) {
    const id = libShelf;
    if (id && await confirmDlg('Eliminare la raccolta?', 'I libri restano nella libreria.', 'Elimina', true)) {
      S.shelves = S.shelves.filter(s => s.id !== id);
      for (const b of books) if (b.shelves.includes(id)) { b.shelves = b.shelves.filter(x => x !== id); await DB.put(b); }
      libShelf = null; saveS(); renderLibrary();
    }
    return;
  }
  if ((el = t.closest('[data-rq]'))) { gQuery = el.dataset.rq; $('#gSearch').value = gQuery; renderSearch(); return; }
  if ((el = t.closest('[data-hlopen]'))) { openReader(el.dataset.b, { spine: +el.dataset.s, off: +el.dataset.o }); return; }
  if ((el = t.closest('[data-book]'))) { openBook(el.dataset.book); return; }
}
function bindLibrary() {
  buildTabbar();
  $('#icLibSearch').innerHTML = I.search; $('#icGSearch').innerHTML = I.search;
  $('#btnAdd').innerHTML = I.plus;
  $('#btnAdd').onclick = () => $('#fileIn').click();
  $('#fileIn').onchange = e => { const f = [...e.target.files]; e.target.value = ''; importFiles(f); };
  $('#bkFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openBackup(f); };
  $('#libSearch').oninput = e => { libQuery = e.target.value; renderLibTab(); };
  $('#gSearch').oninput = e => { gQuery = e.target.value; renderSearch(); };
  $('#gSearch').onchange = rememberQuery;
  $('#gSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { rememberQuery(); e.target.blur(); } });
  $('#btnView').onclick = () => { S.libView = S.libView === 'list' ? 'grid' : 'list'; saveS(); renderLibTab(); };
  $('#sortSel').onchange = e => { S.sort = e.target.value; saveS(); renderLibTab(); };
  const lib = $('#library');
  lib.addEventListener('click', onAction);
  lib.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"]')) { e.preventDefault(); e.target.click(); } });
  lib.addEventListener('pointerdown', e => {
    const c = e.target.closest('.card'); if (!c || e.target.closest('[data-menu]')) return;
    lpT = setTimeout(() => { lpDone = true; bookMenu(c.dataset.book); }, 560);
  });
  ['pointerup', 'pointerleave', 'pointermove', 'pointercancel'].forEach(ev => lib.addEventListener(ev, () => clearTimeout(lpT)));
  lib.addEventListener('contextmenu', e => { const c = e.target.closest('.card'); if (c) { e.preventDefault(); bookMenu(c.dataset.book); } });
  let dragN = 0;
  const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', e => { if (!hasFiles(e) || !$('#reader').hidden) return; e.preventDefault(); dragN++; $('#dropOverlay').hidden = false; });
  window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('dragleave', () => { dragN = Math.max(0, dragN - 1); if (!dragN) $('#dropOverlay').hidden = true; });
  window.addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); dragN = 0; $('#dropOverlay').hidden = true; if ($('#reader').hidden) importFiles(e.dataTransfer.files); });
}
function bindBookPage() {
  const bp = $('#bookpage');
  bp.addEventListener('click', onAction);
  bp.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"]')) { e.preventDefault(); e.target.click(); } });
  bp.addEventListener('click', async e => {
    const t = e.target, b = books.find(x => x.id === curBookId); if (!b) return;
    let el;
    if (t.closest('[data-bpback]')) { closeBook(); return; }
    if ((el = t.closest('[data-bptab]'))) { bpTab = el.dataset.bptab; $$('[data-bptab]', bp).forEach(x => x.setAttribute('aria-current', x === el)); renderBpBody(b); return; }
    if ((el = t.closest('[data-bptoc]'))) { const x = b.toc[+el.dataset.bptoc]; if (x) openReader(b.id, { spine: x.spine, off: x.off }); return; }
    if (t.closest('[data-shelves]')) { shelvesSheet(b); return; }
    if (t.closest('[data-bpshare]')) { shareText(notesText(b), b.title); return; }
    if (t.closest('[data-bpcopy]')) { copyText(notesText(b)); return; }
    if ((el = t.closest('[data-qshare]'))) { const h = b.hl.find(x => x.id === el.dataset.qshare); if (h) quoteSheet(h.text, b); return; }
  });
}

/* ======================= lettore ======================= */
const R = {
  rec: null, book: null, spine: 0, ch: null, page: 0, pages: 1, cols: 1, VW: 0, VH: 0, W: 0, G: 48, ncols: 1, starts: [0],
  off: 0, Gpos: 0, token: 0, busy: false, chrome: true, lastG: null, lastT: 0, skip: true, cpp: 1800, tab: 'toc', pc: null, pcTok: 0,
  searchQ: '', stok: 0, sel: null, back: null, lastAct: 0, tc: 0, wheelT: 0, rw: 0, rh: 0, dragging: false, drag: null, hlId: null
};
const curFont = () => FONTS.find(f => f.id === S.font) || FONTS[0];
const resolveTheme = () => S.rtheme !== 'auto' ? S.rtheme : (matchMedia('(prefers-color-scheme: dark)').matches ? 'notte' : 'carta');
let saveT;
function queueSave() { clearTimeout(saveT); saveT = setTimeout(saveNow, 700); }
async function saveNow() { clearTimeout(saveT); if (R.rec) { try { await DB.put(R.rec); } catch (e) { console.error(e); } } }

/* ---- Barra di stato (iPhone) ----
   Come funziona davvero su iOS 26 (letto dal codice di WebKit, LocalFrameView::fixedContainerEdges):
   - theme-color e apple-mobile-web-app-status-bar-style vengono ignorati;
   - il colore si prende da un elemento fixed in cima allo schermo (centro del bordo superiore),
     largo almeno il 90%, alto più di 10px, opaco e senza backdrop-filter: la striscia #sbTint;
   - iOS lo rilegge SOLO quando un elemento così viene aggiunto o rimosso, MAI quando cambia colore:
     quindi niente transizioni sul colore, e per cambiare la barra si sostituisce la striscia con una nuova
     che nasce già col colore finale, nello stesso istante in cui cambia la schermata.
   rt = tema di lettura; rt = null ripristina i colori dell'app. */
/* PROVA: barra di stato trasparente (apple-mobile-web-app-status-bar-style = black-translucent in index.html).
   Con true si torna alla striscia #sbTint (va rimesso anche lo stile «default» e il div #sbTint in index.html). */
const SB_STRIP = false;
function syncStatusBar(rt) {
  const bg = rt ? getComputedStyle($('#reader')).getPropertyValue('--bg').trim() : '';
  $$('meta[name="theme-color"]').forEach(m => {
    if (!m.dataset.app) m.dataset.app = m.content;
    m.content = bg || m.dataset.app;   /* per i browser che lo rispettano (Android, desktop) */
  });
  document.documentElement.style.backgroundColor = document.body.style.backgroundColor = bg;
  /* anche lo sfondo di base dell'app (quello di «Oggi») prende il colore del tema finché si legge */
  if (bg) document.documentElement.style.setProperty('--bg', bg); else document.documentElement.style.removeProperty('--bg');
  document.documentElement.style.colorScheme = rt ? getComputedStyle($('#reader')).colorScheme : '';
  if (!SB_STRIP) return;
  /* striscia nuova con il colore finale (aggiunta prima, vecchia tolta subito dopo, nello stesso istante) */
  const old = $('#sbTint');
  const el = document.createElement('div');
  el.id = 'sbTint'; el.setAttribute('aria-hidden', 'true');
  if (bg) el.style.backgroundColor = bg;   /* senza bg usa var(--bg) del CSS, cioè i colori dell'app */
  document.body.appendChild(el);
  if (old) old.remove();
}
/* Carica il carattere scelto prima di mostrare il testo, così non si vede quello di ripiego. */
function loadReadingFont() {
  const fam = curFont().css.split(',')[0];
  if (!document.fonts || !fam.startsWith("'")) return Promise.resolve();
  const all = ['400', 'italic 400', '600'].map(v => document.fonts.load(`${v} 20px ${fam}`).catch(() => {}));
  return Promise.race([Promise.all(all), sleep(3000)]);
}
function applyPrefs() {
  const rd = $('#reader'), rt = resolveTheme();
  rd.dataset.rt = rt;
  if (!rd.hidden) { $('#sheetHost').dataset.rt = rt; syncStatusBar(rt); }
  rd.style.setProperty('--rfont', curFont().css);
  rd.style.setProperty('--rlh', S.lh);
  const fl = $('#flow');
  fl.classList.toggle('hy', S.hyphen); fl.classList.toggle('jus', S.justify); fl.classList.toggle('dc', S.dropcap);
  $('#dim').style.opacity = ((100 - S.bright) / 100 * 0.8).toFixed(3);
  $('#warm').style.opacity = (S.warm / 100 * 0.42).toFixed(3);
}
/* Aspetta che il browser abbia davvero disegnato il fotogramma corrente (con rete di sicurezza se rAF non parte). */
function nextPaint() {
  return Promise.race([
    new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))),
    sleep(250)
  ]);
}
async function openReader(id, at) {
  const rec = books.find(b => b.id === id); if (!rec) return;
  if (rec.kind === 'comic') return COMIC.openComic(rec);
  const rd = $('#reader');
  /* Il tema di lettura e la barra di stato vanno applicati SUBITO, nello stesso fotogramma in cui si cambia vista:
     prima si aspettava che il file fosse letto e l'EPUB aperto, e la barra cambiava colore in ritardo. */
  const rt0 = resolveTheme();
  rd.dataset.rt = rt0; $('#sheetHost').dataset.rt = rt0;
  $('#library').hidden = true; rd.hidden = false; $('#loader').hidden = false;
  $('#loaderTxt').textContent = 'Apro «' + rec.title + '»…';
  syncStatusBar(rt0);
  /* EPUB.load blocca il thread: senza questa pausa il fotogramma con il nuovo colore non viene mai disegnato prima */
  await nextPaint();
  try {
    const buf = await DB.file(id);
    if (!buf) throw new Error('il file del libro non è più disponibile');
    R.book = await EPUB.load(buf);
  } catch (e) {
    console.error(e); toast('Impossibile aprire il libro: ' + niceErr(e), 5000);
    rd.hidden = true; $('#library').hidden = false; syncStatusBar(null); return;
  }
  R.rec = rec; rec.opened = Date.now();
  { const k = dayKey(); S.sess[k] = (S.sess[k] || 0) + 1; saveS(); }
  R.lastG = null; R.wpm = S.wpm; R.skip = true; R.back = null; R.searchQ = ''; R.searchHtml = ''; R.searchRes = []; $('#dBody').textContent = ''; R.stok++; R.rw = rd.clientWidth; R.rh = rd.clientHeight;
  applyPrefs(); buildTicks();
  $('#rTitle').textContent = rec.title;
  setChrome(true);
  await loadReadingFont();
  const from = at && at.spine != null ? at : rec.pos;
  await renderChapter(clamp(from.spine, 0, R.book.spine.length - 1), { off: from.off, cause: 'open' });
  $('#loader').hidden = true;
  clearInterval(R.tick);
  R.tick = setInterval(tickStats, 1000);
  R.lastAct = Date.now();
  if (!S.hint) { S.hint = true; saveS(); }
}
async function closeReader() {
  clearInterval(R.tick); TTS.stop(); closeDrawer(); closeAa(); $('#notePop').hidden = true;
  hideBars();
  /* prima si cambia vista e colore, poi si salva: il salvataggio non deve far aspettare la barra */
  $('#reader').hidden = true; $('#library').hidden = false;
  $('#sheetHost').removeAttribute('data-rt');
  syncStatusBar(null);
  $$('#sheetHost .sheet-wrap').forEach(s => s.close());
  await nextPaint();
  await saveNow(); saveSNow();
  if (R.book) R.book.dispose();
  R.pcTok++; R.pc = null; R.book = null; R.ch = null; R.rec = null;
  renderLibrary();
}
function tickStats() {
  if (!R.rec || document.hidden || Date.now() - R.lastAct > 120000) return;
  R.rec.readSecs = (R.rec.readSecs || 0) + 1;
  const k = dayKey(), before = S.days[k] || 0; S.days[k] = before + 1;
  if (before < S.goal * 60 && before + 1 >= S.goal * 60) {
    /* obiettivo raggiunto: su Android subito; su iPhone il colpetto parte al tocco sul pulsante «indietro» del lettore */
    if (navigator.vibrate) haptic('success'); else R.goalHap = true;
  }
  if (++R.tc % 20 === 0) { saveSNow(); queueSave(); }
}

/* ---- capitolo, impaginazione, posizione ---- */
async function waitImages(root) {
  const imgs = $$('img', root).filter(i => !i.complete);
  if (!imgs.length) return;
  await Promise.race([Promise.all(imgs.map(i => new Promise(r => { i.onload = i.onerror = r; }))), sleep(2500)]);
}
async function go(spine, target) {
  R.loading = (R.loading || 0) + 1; R.busy = true;
  try { await renderChapter(spine, target); } finally { R.busy = --R.loading > 0; }
}
async function renderChapter(spine, target) {
  const tok = ++R.token;
  const flow = $('#flow');
  flow.style.opacity = 0;
  const ch = await R.book.chapter(spine);
  if (tok !== R.token) return;
  R.spine = spine; R.ch = ch;
  flow.textContent = '';
  flow.append(...ch.root.cloneNode(true).childNodes);
  let st = $('#bookcss');
  if (!st) { st = document.createElement('style'); st.id = 'bookcss'; document.head.appendChild(st); }
  st.textContent = S.publisher ? ch.css : '';
  R.rec.hl.filter(h => h.spine === spine).forEach(wrapHl);
  /* i paragrafi centrati o a destra (frontespizi, colophon) non vanno rientrati */
  flow.querySelectorAll('p').forEach(p => { const a = getComputedStyle(p).textAlign; if (a === 'center' || a === 'right' || a === 'end') p.style.textIndent = '0'; });
  await waitImages(flow);
  if (tok !== R.token) return;
  await layout(target || {});
}
async function layout(target) {
  const tok = R.token;
  const rd = $('#reader'), pg = $('#page'), flow = $('#flow');
  const mxs = [10, 20, 34, 56];
  let mx = mxs[S.margin] || 20;
  const RW = rd.clientWidth;
  if (RW >= 900) mx += [0, 14, 44, 90][S.margin] || 0;
  const avail = RW - 2 * mx, paged = S.mode === 'paged';
  const cols = paged && S.spread === 'auto' && avail >= 900 ? 2 : 1;
  const pw = Math.min(avail, cols === 2 ? 1380 : 700);
  rd.style.setProperty('--px', ((RW - pw) / 2) + 'px');
  rd.style.setProperty('--pw', pw + 'px');
  rd.style.setProperty('--rsize', ((RW < 520 ? 17 : 19) * S.size / 100).toFixed(2) + 'px');
  pg.classList.toggle('scroll', !paged); flow.classList.toggle('paged', paged);
  $('#scPrev').hidden = paged || R.spine === 0; $('#scNext').hidden = paged || R.spine >= R.book.spine.length - 1;
  const VW = pg.clientWidth, VH = pg.clientHeight;
  R.VW = VW; R.VH = VH; R.cols = cols;
  pg.style.setProperty('--ph', Math.max(120, VH - 8) + 'px');
  if (paged) {
    const G = cols === 2 ? Math.round(Math.min(96, VW * 0.06)) : 48;
    R.G = G; R.W = (VW - (cols - 1) * G) / cols;
    Object.assign(flow.style, { height: VH + 'px', width: VW + 'px', columnCount: cols, columnGap: G + 'px', columnFill: 'auto' });
    flow.style.transition = 'none'; flow.style.transform = 'none';
    await raf();
    if (tok !== R.token) return;      /* nel frattempo è stato chiesto un altro capitolo */
    R.ncols = Math.max(1, Math.round((flow.scrollWidth + G) / (R.W + G)));
    R.pages = Math.ceil(R.ncols / cols);
    R.starts = computeColStarts();
    if (R.ch.chars > 600 && R.pages > 1) { R.cpp = R.ch.chars / R.pages; if (R.rec) R.rec.cpp = Math.round(R.cpp); }
    flow.style.transition = '';
    pcSetup();
  } else {
    ['height', 'width', 'columnCount', 'columnGap', 'columnFill', 'transform'].forEach(k => { flow.style[k] = ''; });
    R.ncols = 1; R.pages = 1; R.starts = [0]; R.cpp = 2400;
    await raf();
  }
  let off = 0;
  if (target.frag != null) off = anchorOff(flow, target.frag);
  else if (target.off != null) off = target.off;
  if (paged) {
    const p = target.page === 'last' ? R.pages - 1 : target.page === 'first' ? 0 : pageOfOff(off);
    setPage(p, { instant: true, quiet: true });
  } else if (target.page === 'last') pg.scrollTop = pg.scrollHeight;
  else if (target.page === 'first') pg.scrollTop = 0;
  else scrollToOff(off);
  if (target.cause === 'layout' || target.cause === 'jump' || target.cause === 'open') R.skip = true;
  flow.style.opacity = 1;
  onPos(target.cause || 'jump');
}
function computeColStarts() {
  const flow = $('#flow'), fl = flow.getBoundingClientRect().left, cw = R.W + R.G, n = R.ncols;
  const starts = new Array(n).fill(null), rg = document.createRange();
  const colOf = r => clamp(Math.floor((r.left - fl + 1) / cw), 0, n - 1);
  const colAt = (t, i, len) => {
    for (let k = i; k < len; k++) {
      rg.setStart(t, k); rg.setEnd(t, k + 1);
      const r = rg.getClientRects()[0];
      if (r && r.width > 0.1) return { c: colOf(r), k };
    }
    return null;
  };
  const tw = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT);
  let off = 0, node;
  while ((node = tw.nextNode())) {
    const len = node.data.length, base = off; off += len;
    if (!len) continue;
    const a = colAt(node, 0, len); if (!a) continue;
    let z = null;
    for (let k = len - 1; k >= a.k; k--) {
      rg.setStart(node, k); rg.setEnd(node, k + 1);
      const r = rg.getClientRects()[0];
      if (r && r.width > 0.1) { z = { c: colOf(r), k }; break; }
    }
    if (!z) z = a;
    if (starts[a.c] == null) starts[a.c] = base + a.k;
    for (let c = a.c + 1; c <= z.c; c++) {
      if (starts[c] != null) continue;
      let lo = a.k, hi = z.k;
      while (lo < hi) { const mid = (lo + hi) >> 1; const m = colAt(node, mid, len); if (m && m.c >= c) hi = mid; else lo = mid + 1; }
      const m = colAt(node, lo, len);
      starts[c] = base + (m ? m.k : lo);
    }
  }
  if (starts[0] == null) starts[0] = 0;
  for (let c = 1; c < n; c++) starts[c] = Math.max(starts[c] == null ? starts[c - 1] : starts[c], starts[c - 1]);
  return starts;
}
function pageOfOff(off) {
  const s = R.starts; let lo = 0, hi = s.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid] <= off) lo = mid; else hi = mid - 1; }
  return Math.floor(lo / R.cols);
}
const pageStart = p => R.starts[Math.min(p * R.cols, R.ncols - 1)] || 0;
const pageEnd = p => { const j = (p + 1) * R.cols; return j < R.ncols ? R.starts[j] : R.ch.chars; };
/* ---- effetti di sfogliamento ---- */
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function stopFx() { if (R.fx) { const f = R.fx; R.fx = null; f(); } }
function flowTo(p) { const f = $('#flow'); f.style.transition = 'none'; f.style.transform = `translate3d(${-p * (R.VW + R.G)}px,0,0)`; void f.offsetWidth; f.style.transition = ''; }
/* posizione esatta (anche frazionaria) della pagina: offsetLeft/Top arrotondano e la copia risultava spostata di mezzo pixel */
function placeBody(body, rd, pg) {
  const a = rd.getBoundingClientRect(), b = pg.getBoundingClientRect();
  Object.assign(body.style, { left: (b.left - a.left) + 'px', top: (b.top - a.top) + 'px', width: b.width + 'px', height: b.height + 'px' });
}
/* copia del testo in basso («Mancano 13 minuti…») che viaggia insieme alla pagina */
function footClone() {
  if ($('#reader').classList.contains('chrome-on')) return null;
  const f = mk('pc-ft'); f.textContent = $('#footer').textContent; return f;
}
const mk = (cls) => { const d = document.createElement('div'); d.className = cls; return d; };
/* Stile "Libri" di iOS: la pagina è un foglio con gli angoli arrotondati che scivola via sopra quella successiva (o ritorna da sinistra) */
function cardBegin(from, to, gesture, opts) {
  const chap = !!(opts && opts.chapter);   /* cambio di capitolo: la pagina di destinazione non esiste ancora, la carica chapBegin */
  stopFx();                                /* mai due fogli sovrapposti: un'animazione ancora in corso viene chiusa prima */
  const fwd = to > from, rd = $('#reader'), pg = $('#page'), flow = $('#flow');
  const card = mk('pcard'), dim = mk('pc-dim'), rh = mk('pc-rh'), body = mk('pc-pg');
  rh.textContent = $('#runHead').textContent;
  const ft = footClone();
  // Il foglio comprende TUTTA l'interfaccia stampata: testata, area di lettura,
  // piè di pagina e segnalibro. In questo modo anche titolo e minutaggio
  // restano solidali al foglio durante la piega.
  Object.assign(body.style, { left: '0px', top: '0px', width: rd.clientWidth + 'px', height: rd.clientHeight + 'px', overflow: 'visible' });
  const cardPg = from, underPg = to; // in entrambi i versi il foglio che si muove è la pagina di partenza
  const rb = bmOnPage(cardPg) ? mk('pc-rb') : null;
  if (!chap) setRibbon(!!bmOnPage(underPg), false);
  $('#footer').style.zIndex = 2;
  const c = flow.cloneNode(true);
  c.removeAttribute('id'); c.className = 'flow-snap ' + flow.className;
  const rr = rd.getBoundingClientRect(), pr = pg.getBoundingClientRect();
  Object.assign(c.style, { position: 'absolute', left: (pr.left - rr.left) + 'px', top: (pr.top - rr.top) + 'px', transition: 'none', opacity: 1, willChange: 'auto', transform: `translateX(${-from * (R.VW + R.G)}px)` });
  c.style.setProperty('--ph', pg.style.getPropertyValue('--ph'));
  body.appendChild(rh); body.appendChild(c); if (ft) body.appendChild(ft); if (rb) body.appendChild(rb); card.append(body);
  const w = rd.clientWidth;
  rd.classList.add('turning');       /* barre e piè di pagina scorrono via SOTTO il foglio, senza animazioni che lo coprano */
  rd.append(dim, card);
  if (!chap) flowTo(to);             /* sotto compare già la pagina di destinazione, in avanti e all'indietro */
  const st = { fwd, from, to, w, card, dim, x: fwd ? 0 : -w, done: false };
  if (S.turn === 'curl' && window.GoCurl && GoCurl.init(st, card, rd, { clientY: gesture && gesture.clientY, stride: R.VW + R.G })) dim.style.display = 'none';   /* piega geometrica che segue il punto di presa */
  cardSet(st, st.x);
  return st;
}
function cardSet(st, x) {
  if (st.done) return;               /* un frame in ritardo non deve toccare un foglio già rimosso */
  st.x = x;
  if (st.cu) { st.cu.set(Math.min(1, Math.max(0, -x / st.w))); return; }
  /* Stesse regole del Curl: il foglio che si muove è la pagina di partenza, sotto c'è già quella di destinazione.
     In avanti il foglio esce a sinistra; all'indietro esce a destra (x va da -w, foglio fermo, a 0, foglio uscito). */
  const cover = st.fwd ? 1 + x / st.w : -x / st.w;                  /* quanta parte dello schermo copre il foglio */
  const travel = 1 - cover;
  st.card.classList.toggle('rev', !st.fwd);
  st.card.style.transform = `translate3d(${st.fwd ? x : x + st.w}px,0,0)`;
  st.dim.style.opacity = (0.26 * cover).toFixed(3);
  const sh = `translate3d(${(0.16 * st.w * cover).toFixed(1)}px,0,0)`;
  $('#page').style.transform = sh; $('#runHead').style.transform = sh;
  $('#footer').style.translate = $('#ribbon').style.translate = (0.16 * st.w * cover).toFixed(1) + 'px';
  /* gli angoli si arrotondano man mano che il foglio si scosta: a pagina ferma sono già dritti, niente scatto finale */
  st.card.style.setProperty('--cr-k', Math.min(1, travel * 7).toFixed(3));
  st.card.style.setProperty('--sh', (0.5 * Math.min(1, cover * 1.6)).toFixed(3));
}
/* Rete di sicurezza: toglie qualsiasi foglio rimasto orfano (eccezione a metà costruzione, animazione mai conclusa)
   e riporta il lettore alla pagina corrente. Si usa solo quando nessuna piega è in corso. */
function sweepTurn() {
  const rd = $('#reader');
  const left = $$('.pcard, .pc-dim, .pc-curl', rd);
  if (left.length || rd.classList.contains('turning')) {
    left.forEach(n => n.remove());
    rd.classList.remove('turning');
    $('#page').style.transform = ''; $('#runHead').style.transform = ''; $('#footer').style.translate = ''; $('#footer').style.zIndex = ''; $('#ribbon').style.translate = '';
    if (R.ch) flowTo(R.page);
    syncRibbon(false);
  }
}
function cardEnd(st, commit) {
  if (st.done) return; st.done = true;
  st.card.remove(); st.dim.remove(); if (st.cu) st.cu.end();
  $('#reader').classList.remove('turning');
  $('#page').style.transform = ''; $('#runHead').style.transform = ''; $('#footer').style.translate = ''; $('#footer').style.zIndex = ''; $('#ribbon').style.translate = '';
  if (!commit && !st.chap) flowTo(st.from);       /* annullato: si torna alla pagina di partenza (in commit resta già la destinazione) */
  syncRibbon(false);
}
function cardAnimate(st, toX, dur, commit, then) {
  const x0 = st.x, t0 = performance.now();
  const ease = st.io ? (t => t * t * t * (t * (6 * t - 15) + 10)) : (t => 1 - Math.pow(1 - t, 3.2));   /* curl: partenza e arrivo dolci */
  let raf = 0, over = false, wd = 0;
  const finish = () => {
    if (over) return; over = true; cancelAnimationFrame(raf); clearTimeout(wd);
    const done = () => {
      try { cardEnd(st, commit); } catch (e) { console.error(e); sweepTurn(); }
      if (R.fx === finish) R.fx = null;
      try { if (then) then(); } catch (e) { console.error(e); }
    };
    /* capitolo: se il gesto è annullato, sotto va ricaricato il capitolo di partenza prima di togliere il foglio
       (con un limite di tempo: se il caricamento si blocca il foglio viene tolto lo stesso) */
    if (st.chap && !commit) { Promise.race([go(st.chap.spine0, { off: st.chap.off0, cause: 'layout' }), sleep(3000)]).then(done, done); } else done();
  };
  R.fx = finish;
  /* se il browser non produce i frame (scheda in secondo piano, rallentamenti), la piega si chiude comunque */
  wd = setTimeout(finish, dur + 450);
  const lift0 = st.cu ? st.cu.lift : 0;
  const step = now => {
    const t = Math.min(1, (now - t0) / dur);
    const k = ease(t);
    // On release, carry the last diagonal gesture smoothly into the
    // automatic turn instead of freezing its Y offset and snapping at end.
    if (st.cu) st.cu.lift = lift0 * (1 - k);
    cardSet(st, x0 + (toX - x0) * k);
    if (t < 1) raf = requestAnimationFrame(step); else finish();
  };
  raf = requestAnimationFrame(step);
}
function turnFx(from, to) {
  let st;
  try { st = cardBegin(from, to); } catch (e) { console.error(e); sweepTurn(); return; }
  if (st.cu) { st.io = true; st.cu.programmatic = true; }
  cardAnimate(st, st.fwd ? -st.w : 0, 420, true);
}
/* Cambio di capitolo con lo stesso effetto: il foglio è la copia della pagina attuale e resta sopra mentre sotto si carica il capitolo nuovo */
function chapBegin(dir, gesture) {
  const spine0 = R.spine, off0 = pageStart(R.page);
  const st = cardBegin(R.page, R.page + dir, gesture, { chapter: true });
  st.chap = { spine0, off0, ready: go(spine0 + dir, { page: dir > 0 ? 'first' : 'last', cause: 'turn' }).catch(e => { console.error(e); }) };
  return st;
}
async function chapterTurn(dir) {
  const st = chapBegin(dir);
  if (st.cu) { st.io = true; st.cu.programmatic = true; }
  const ok = await Promise.race([st.chap.ready.then(() => true), sleep(5000).then(() => false)]);
  if (st.done) return;
  cardAnimate(st, ok === st.fwd ? -st.w : 0, 420, ok);   /* caricamento bloccato: il foglio torna al capitolo di partenza invece di restare a metà */
}
const cardFx = () => S.mode === 'paged' && (S.turn === 'sfoglia' || S.turn === 'curl') && !reduceMotion();
/* Dissolvenza incrociata: la pagina nuova è già sotto, la copia della vecchia svanisce sopra (nessun lampo di vuoto) */
function fadeFx(from, to) {
  const rd = $('#reader'), pg = $('#page'), flow = $('#flow');
  const ov = mk('pcard'), rh = mk('pc-rh'), body = mk('pc-pg');
  ov.style.borderRadius = '0'; ov.style.boxShadow = 'none';
  rh.textContent = $('#runHead').textContent;
  const ft = footClone();
  const rb = $('#ribbon').classList.contains('on') ? mk('pc-rb') : null;
  setRibbon(!!bmOnPage(to), false);
  $('#footer').style.zIndex = 2;
  placeBody(body, rd, pg);
  const c = flow.cloneNode(true);
  c.style.setProperty('--ph', pg.style.getPropertyValue('--ph'));
  c.removeAttribute('id'); c.className = 'flow-snap ' + flow.className;
  Object.assign(c.style, { transition: 'none', opacity: 1, willChange: 'auto', transform: `translateX(${-from * (R.VW + R.G)}px)` });
  body.appendChild(c); ov.append(rh, body); if (ft) ov.append(ft); if (rb) ov.append(rb);
  flowTo(to);
  rd.append(ov);
  const a = ov.animate({ opacity: [1, 0] }, { duration: 280, easing: 'ease-in-out', fill: 'forwards' });
  const end = () => { try { a.cancel(); } catch (e) { /* ok */ } ov.remove(); $('#footer').style.zIndex = ''; };
  R.fx = end; a.onfinish = () => { if (R.fx === end) R.fx = null; end(); };
  setTimeout(() => { if (ov.isConnected) { if (R.fx === end) R.fx = null; end(); } }, 280 + 450);   /* mai un velo rimasto a metà */
}
function setPage(p, o) {
  o = o || {};
  stopFx();
  p = clamp(p, 0, R.pages - 1);
  const prevP = R.page; R.page = p;
  const flow = $('#flow'), t = `translate3d(${-p * (R.VW + R.G)}px,0,0)`;
  const fx = !o.instant && !o.quiet && S.mode === 'paged' && Math.abs(p - prevP) === 1 && !reduceMotion();
  if (fx && (S.turn === 'sfoglia' || S.turn === 'curl')) turnFx(prevP, p);
  else if (fx && S.turn === 'dissolvi') fadeFx(prevP, p);
  else if (o.instant || (fx && S.turn === 'nessuno') || (!o.quiet && S.turn === 'nessuno' && S.mode === 'paged')) { flow.style.transition = 'none'; flow.style.transform = t; void flow.offsetWidth; flow.style.transition = ''; }
  else flow.style.transform = t;
  if (!o.quiet) onPos('turn');
}
function offsetBefore(node, o) {
  const r = document.createRange();
  r.setStart($('#flow'), 0); r.setEnd(node, o);
  return r.toString().length;
}
function scrollTopOff() {
  const pg = $('#page'), flow = $('#flow');
  if (pg.scrollTop < 4) return 0;
  const pr = pg.getBoundingClientRect(), x = pr.left + pr.width / 2;
  for (const dy of [8, 20, 40, 70]) {
    const y = pr.top + dy; let n = null, o = 0;
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { n = p.offsetNode; o = p.offset; } }
    else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { n = r.startContainer; o = r.startOffset; } }
    if (n && flow.contains(n)) return offsetBefore(n, o);
  }
  return R.off;
}
function posAt(off) {
  const tw = document.createTreeWalker($('#flow'), NodeFilter.SHOW_TEXT);
  let pos = 0, n, last = null;
  while ((n = tw.nextNode())) { const l = n.data.length; if (off < pos + l) return { node: n, o: off - pos }; pos += l; last = n; }
  return last ? { node: last, o: last.data.length } : null;
}
function scrollToOff(off) {
  const pg = $('#page'), p = posAt(off);
  if (!p || off <= 0) { pg.scrollTop = 0; return; }
  const rg = document.createRange();
  rg.setStart(p.node, p.o); rg.setEnd(p.node, Math.min(p.node.data.length, p.o + 1));
  const r = rg.getBoundingClientRect();
  pg.scrollTop = pg.scrollTop + (r.top - pg.getBoundingClientRect().top) - 6;
}
function anchorOff(root, frag) {
  if (!frag) return 0;
  const el = root.querySelector('[data-oid="' + cssq(frag) + '"]'); if (!el) return 0;
  const r = document.createRange(); r.setStart(root, 0); r.setEndBefore(el);
  return r.toString().length;
}
const currentOff = () => S.mode === 'paged' ? pageStart(R.page) : scrollTopOff();
const visStart = () => S.mode === 'paged' ? pageStart(R.page) : R.off;
const visEnd = () => S.mode === 'paged' ? pageEnd(R.page) : Math.min(R.ch.chars, R.off + 1400);

/* ---- tempo, capitoli, avanzamento ---- */
function chapInfo(G) {
  const t = R.rec.toc; let k = -1;
  for (let i = 0; i < t.length; i++) { if (t[i].g <= G + 2) k = i; else break; }
  const start = k < 0 ? 0 : t[k].g;
  const end = k + 1 < t.length ? t[k + 1].g : R.rec.totalChars;
  return { k, start, end, label: k < 0 ? 'Inizio' : t[k].label };
}
function wordsBetween(a, b) {
  const r = R.rec; let w = 0;
  for (let i = 0; i < r.spineChars.length; i++) {
    const s = r.cum[i], e = s + r.spineChars[i];
    if (e <= a) continue; if (s >= b) break;
    w += (Math.min(b, e) - Math.max(a, s)) * (r.spineWords[i] / Math.max(1, r.spineChars[i]));
  }
  return w;
}
/* R.wpm è la velocità fissata all'apertura del libro: S.wpm continua a imparare, ma il tempo mostrato non risale mentre si va avanti */
const minutesBetween = (a, b) => wordsBetween(a, b) / (R.wpm || S.wpm);
const plur = (n, one, many) => `${nf(n)} ${n === 1 ? one : many}`;
/* ---- conteggio pagine esatto ----
   Il capitolo aperto è misurato davvero (R.ncols). Gli altri capitoli vengono impaginati in sottofondo, fuori schermo, con le stesse impostazioni
   (cache salvata nel libro per ogni combinazione di schermo/carattere/margini). Finché un capitolo non è misurato se ne stima la lunghezza
   con la media delle colonne per carattere dei capitoli già noti: il numero cambia solo quando arriva una misura, mai a ogni giro pagina. */
function pcKey() {
  const f = $('#flow'), cs = getComputedStyle(f);
  return [R.VW, R.VH, R.cols, Math.round(R.G), cs.fontSize, cs.lineHeight, cs.fontFamily, f.className.replace(/\bpaged\b/, '').trim(), S.publisher ? 1 : 0, 'm2'].join('|');
}
function pcRatio() {
  const r = R.rec, n = R.pc.n; let c = 0, k = 0;
  for (let i = 0; i < n.length; i++) if (n[i] != null) { c += n[i]; k += r.spineChars[i]; }
  return k ? c / k : 1 / (R.cpp || 1800);
}
function pageInfo() {
  const r = R.rec;
  if (S.mode !== 'paged' || !R.pc || R.pc.n.length !== r.spineChars.length) {
    const cpp = r.cpp || 1800, G = R.Gpos, tot = Math.max(1, Math.ceil(r.totalChars / cpp));
    const left = n => Math.max(0, Math.ceil(n / cpp) - 1);
    const info = chapInfo(G);
    return { cur: Math.min(tot, Math.floor(G / cpp) + 1), total: tot, leftCh: left(info.end - G), leftBook: left(r.totalChars - G) };
  }
  const ratio = pcRatio(), n = R.pc.n, cnt = i => n[i] != null ? n[i] : Math.max(1, Math.round(r.spineChars[i] * ratio));
  let before = 0, after = 0;
  for (let i = 0; i < n.length; i++) { if (i < R.spine) before += cnt(i); else if (i > R.spine) after += cnt(i); }
  const total = before + R.ncols + after;
  const leftCh = Math.max(0, R.ncols - (R.page + 1) * R.cols);
  return { cur: Math.min(total, before + R.page * R.cols + 1), total, leftCh, leftBook: leftCh + after };
}
async function pcMeasure(i, host) {
  const f = $('#flow'), ch = await R.book.chapter(i);
  const m = document.createElement('div');
  m.className = 'flow-snap ' + f.className;
  Object.assign(m.style, { position: 'absolute', left: '0', top: '0', transition: 'none', opacity: 1, transform: 'none', height: R.VH + 'px', width: R.VW + 'px', columnCount: R.cols, columnGap: R.G + 'px', columnFill: 'auto' });
  m.append(...ch.root.cloneNode(true).childNodes);
  host.append(m);
  m.querySelectorAll('p').forEach(p => { const a = getComputedStyle(p).textAlign; if (a === 'center' || a === 'right' || a === 'end') p.style.textIndent = '0'; });
  await waitImages(m);
  const c = Math.max(1, Math.round((m.scrollWidth + R.G) / (R.W + R.G)));
  m.remove();
  return c;
}
async function pcRun() {
  const tok = ++R.pcTok, pc = R.pc, rd = $('#reader'), pg = $('#page');
  if (!pc.n.some(v => v == null)) return;
  const host = mk('pc-measure');
  host.style.setProperty('--ph', pg.style.getPropertyValue('--ph'));
  const a = rd.getBoundingClientRect(), b = pg.getBoundingClientRect();
  Object.assign(host.style, { left: (b.left - a.left) + 'px', top: (b.top - a.top) + 'px', width: b.width + 'px', height: b.height + 'px' });
  rd.append(host);
  try {
    const order = pc.n.map((_, i) => i).sort((x, y) => Math.abs(x - R.spine) - Math.abs(y - R.spine));
    for (const i of order) {
      if (tok !== R.pcTok) return;
      if (pc.n[i] != null) continue;
      while (R.fx || R.busy || R.dragging || R.drag) { await sleep(150); if (tok !== R.pcTok) return; }
      let c = null;
      try { c = await pcMeasure(i, host); } catch (e) { console.error(e); }
      if (tok !== R.pcTok) return;
      if (c) pc.n[i] = c;
      await sleep(20);
    }
    const tot = pc.n.reduce((x, y) => x + (y || 0), 0);
    if (tot > 0 && R.rec) R.rec.cpp = Math.round(R.rec.totalChars / tot);
    queueSave(); updateChrome();
  } finally { host.remove(); }
}
function pcSetup() {
  const r = R.rec, key = pcKey(), N = r.spineChars.length;
  if (!R.pc || R.pc.key !== key || R.pc.n.length !== N) {
    const saved = r.pc && r.pc.key === key && r.pc.n && r.pc.n.length === N ? r.pc.n.slice() : new Array(N).fill(null);
    R.pc = { key, n: saved };
  }
  R.pc.n[R.spine] = R.ncols;
  r.pc = R.pc;
  pcRun();
}
function footerText(info, G) {
  const r = R.rec;
  switch (S.footer) {
    case 0: { const m = minutesBetween(G, info.end); return m < 0.5 ? 'Meno di un minuto alla fine del capitolo' : `Mancano ${fmtMin(m)} alla fine del capitolo`; }
    case 1: { const n = pageInfo().leftCh; return n === 0 ? 'Ultima pagina del capitolo' : (n === 1 ? 'Manca 1 pagina' : `Mancano ${nf(n)} pagine`) + ' alla fine del capitolo'; }
    case 2: { const n = pageInfo().leftBook; return n === 0 ? 'Ultima pagina del libro' : (n === 1 ? 'Manca 1 pagina' : `Mancano ${nf(n)} pagine`) + ' alla fine del libro'; }
    case 3: { const m = minutesBetween(G, r.totalChars); return m < 0.5 ? 'Meno di un minuto alla fine del libro' : `Mancano ${fmtMin(m)} alla fine del libro`; }
    case 4: { const pi = pageInfo(); return `Pagina ${nf(pi.cur)} di ${nf(pi.total)}`; }
    default: return `${Math.round(r.progress * 100)}% letto`;
  }
}
function onPos(cause) {
  const r = R.rec; if (!r || !R.ch) return;
  const off = currentOff();
  R.off = off;
  const G = r.cum[R.spine] + off;
  R.Gpos = G;
  const now = performance.now();
  if (R.skip || R.lastG == null) R.maxG = G;
  if (cause === 'turn' && !R.skip && R.lastG != null && R.lastG >= R.maxG - 2 && S.wpmAuto && !document.hidden) {
    const dc = G - R.lastG, dt = (now - R.lastT) / 1000;
    if (dc > 0 && dc < 6000 && dt >= 1.5 && dt <= 200) {
      const wpm = dc * (r.totalWords / Math.max(1, r.totalChars)) / dt * 60;
      if (wpm >= 60 && wpm <= 900) {
        const a = S.wpmN < 8 ? 0.2 : 0.06;
        S.wpm = Math.round(S.wpm * (1 - a) + clamp(wpm, S.wpm * 0.6, S.wpm * 1.6) * a); S.wpmN++; saveS();
      }
    }
  }
  R.lastG = G; R.maxG = Math.max(R.maxG, G); R.lastT = now; R.skip = false;
  r.pos = { spine: R.spine, off }; r.progress = clamp(G / Math.max(1, r.totalChars), 0, 1);
  R.lastAct = Date.now();
  updateChrome(); queueSave();
}
const bmIn = (s, e) => R.rec.bookmarks.find(b => b.spine === R.spine && b.off >= s && b.off < Math.max(e, s + 1));
const bmHere = () => bmIn(visStart(), visEnd());
const bmOnPage = p => bmIn(pageStart(p), pageEnd(p));
/* il nastro scende dall'alto quando il segnalibro nasce e risale quando viene tolto; nei cambi pagina compare senza animazione */
function setRibbon(on, animate) {
  const rb = $('#ribbon');
  rb.classList.toggle('anim', !!animate);
  void rb.offsetWidth;
  rb.classList.toggle('on', !!on);
}
const syncRibbon = animate => setRibbon(!!bmHere(), animate);
function updateChrome(animateRibbon) {
  const r = R.rec, G = R.Gpos, info = chapInfo(G);
  $('#runHead').textContent = info.k < 0 ? r.title : info.label;
  $('#footer').textContent = footerText(info, G);
  if (!R.dragging) $('#scrub').value = Math.round(G / Math.max(1, r.totalChars) * 1000);
  const pi = pageInfo();
  $('#scrubL').textContent = 'Pagina ' + nf(pi.cur) + ' di ' + nf(pi.total);
  const left = minutesBetween(G, r.totalChars);
  $('#scrubR').textContent = left < 1 ? 'Meno di 1 min' : 'Mancano ' + fmtMin(left);
  $('#scrub').style.setProperty('--p', ($('#scrub').value / 10) + '%');
  const bm = bmHere();
  if (!R.fx) setRibbon(!!bm, animateRibbon === true);
  $('#bMark').classList.toggle('on', !!bm);
  $('#bMark').setAttribute('aria-pressed', bm ? 'true' : 'false');
  if (R.tab === 'toc' && $('#reader').classList.contains('drawer-on')) renderDrawer();
}
function buildTicks() {
  const r = R.rec;
  const marks = r.toc.filter(t => t.level === 0 || r.toc.length < 40);
  R.tickPos = marks.map(t => t.g / Math.max(1, r.totalChars) * 1000);   /* posizioni sul cursore (0–1000) per il feedback */
  $('#ticks').innerHTML = marks.map(t => `<i style="left:${(t.g / Math.max(1, r.totalChars) * 100).toFixed(2)}%"></i>`).join('');
}
function pushBack() {
  if (!R.ch) return;
  R.back = { spine: R.spine, off: R.off };
  const p = $('#backPill'); p.textContent = 'Torna dove eri'; p.hidden = false;
  clearTimeout(R.backT); R.backT = setTimeout(() => { p.hidden = true; }, 12000);
}
const hideBack = () => { $('#backPill').hidden = true; };

/* ---- navigazione ---- */
function clearTemp() { $$('mark[data-sm]', $('#flow')).forEach(unwrapMark); }
async function next() {
  if (!R.ch || R.drag) return;       /* durante un trascinamento tasti, rotella e tocchi non devono aprire un secondo foglio */
  stopFx();                           /* chiude l'animazione in corso: così R.page è già aggiornato */
  if (R.busy) return;
  hideBack(); clearTemp(); hideBars();
  if (R.chrome && S.mode === 'paged') setChrome(false);   /* prima la barra, poi il foglio: la copia del piè di pagina nasce corretta */
  if (S.mode === 'paged') { if (R.page < R.pages - 1) { setPage(R.page + 1); return; } }
  else { const pg = $('#page'); if (pg.scrollTop + pg.clientHeight < pg.scrollHeight - 6) { pg.scrollBy({ top: pg.clientHeight * 0.88, behavior: 'smooth' }); return; } }
  if (R.spine < R.book.spine.length - 1) { if (cardFx()) await chapterTurn(1); else await go(R.spine + 1, { page: 'first', cause: 'turn' }); }
  else finishBook();
}
async function prev() {
  if (!R.ch || R.drag) return;
  stopFx();
  if (R.busy) return;
  hideBack(); clearTemp(); hideBars();
  if (R.chrome && S.mode === 'paged') setChrome(false);
  if (S.mode === 'paged') { if (R.page > 0) { setPage(R.page - 1); return; } }
  else { const pg = $('#page'); if (pg.scrollTop > 4) { pg.scrollBy({ top: -pg.clientHeight * 0.88, behavior: 'smooth' }); return; } }
  if (R.spine > 0) { if (cardFx()) await chapterTurn(-1); else await go(R.spine - 1, { page: 'last', cause: 'turn' }); }
}
function finishBook() {
  const r = R.rec;
  if (!r.finished) { r.finished = true; r.progress = 1; queueSave(); toast('Hai finito «' + r.title + '»'); }
  else toast('Sei arrivato alla fine del libro');
  TTS.stop();
}
async function goPos(spine, off, opts) {
  opts = opts || {};
  if (!opts.noBack) pushBack();
  R.skip = true; hideBars(); clearTemp();
  if (spine === R.spine && R.ch && !R.busy) {
    if (S.mode === 'paged') setPage(pageOfOff(off), { instant: true }); else { scrollToOff(off); onPos('jump'); }
  } else await go(spine, { off, cause: 'jump' });
}
function spineAtG(G) {
  const r = R.rec; let i = r.cum.length - 1;
  for (let k = 0; k < r.cum.length; k++) { if (r.spineChars[k] > 0 && G < r.cum[k] + r.spineChars[k]) { i = k; break; } }
  return { spine: i, off: clamp(Math.round(G - r.cum[i]), 0, Math.max(0, r.spineChars[i] - 1)) };
}
async function navTo(idx, frag) {
  let off = 0;
  if (frag) {
    if (idx === R.spine) off = anchorOff($('#flow'), frag);
    else off = R.book.anchorOffset((await R.book.chapter(idx, { light: true })).root, frag);
  }
  await goPos(idx, off);
}
async function noteText(idx, frag) {
  const root = idx === R.spine ? $('#flow') : (await R.book.chapter(idx, { light: true })).root;
  const el = root.querySelector('[data-oid="' + cssq(frag) + '"]'); if (!el) return '';
  const box = /^(aside|li|p|div|section|blockquote|dd)$/i.test(el.localName) ? el : (el.closest('aside,li,p,div,dd') || el);
  const t = box.textContent.replace(/[\u21a9\u21b5\u2191]/g, '').replace(/\s+/g, ' ').trim();
  return t.length > 1500 ? '' : t;
}
/* l'elemento che contiene la nota di destinazione: serve per capire se un numerino cliccato è il suo "torna al testo" */
function noteBoxOf(frag) {
  const el = frag && $('#flow').querySelector('[data-oid="' + cssq(frag) + '"]'); if (!el) return null;
  return /^(aside|li|p|div|section|blockquote|dd)$/i.test(el.localName) ? el : (el.closest('aside,li,p,div,dd') || el);
}
async function onLink(a) {
  const np = $('#notePop');
  /* secondo tocco sullo stesso numerino: chiude la nota */
  if (!np.hidden && R.noteA === a) { np.hidden = true; R.noteA = null; return; }
  np.hidden = true; R.noteA = null;
  const idx = R.book.spine.findIndex(s => s.path === a.dataset.path), frag = a.dataset.frag;
  if (idx < 0) { toast('Questo collegamento non porta a una pagina del libro'); return; }
  const small = a.dataset.note || /^[\[(]?\d{1,3}[\])]?$|^[*†‡§]+$/.test(a.textContent.trim());
  /* sono arrivato a una nota cliccando un numerino: toccando il numerino della nota torno esattamente dove leggevo */
  const nb = R.noteBack;
  if (nb && small && R.spine === nb.dest.spine) {
    const box = noteBoxOf(nb.dest.frag);
    if (box && box.contains(a)) { R.noteBack = null; hideBack(); goPos(nb.spine, nb.off, { noBack: true }); return; }
  }
  const dest = { spine: idx, frag };
  const goNote = () => { R.noteBack = small ? { spine: R.spine, off: R.off, dest } : null; return navTo(idx, frag); };
  if (small && frag) {
    const t = await noteText(idx, frag);
    if (t) {
      np.innerHTML = `<div>${esc(t)}</div><div class="row"><button class="btn" data-x>Chiudi</button><button class="btn primary" data-g>Vai alla nota</button></div>`;
      np.hidden = false; R.noteA = a;
      $('[data-x]', np).onclick = () => { np.hidden = true; R.noteA = null; };
      $('[data-g]', np).onclick = () => { np.hidden = true; R.noteA = null; goNote(); };
      return;
    }
  }
  goNote();
}

/* ---- evidenziazioni, note, segnalibri ---- */
function wrapRange(root, start, end, cls, attrs) {
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), todo = [];
  let pos = 0, n;
  while ((n = tw.nextNode())) {
    const s = pos, e = pos + n.data.length; pos = e;
    if (e <= start) continue; if (s >= end) break;
    todo.push([n, Math.max(start, s) - s, Math.min(end, e) - s]);
  }
  const marks = [];
  for (const [t0, a, b] of todo) {
    if (!/\S/.test(t0.data.slice(a, b))) continue;
    let t = t0;
    if (a > 0) t = t.splitText(a);
    if (b - a < t.data.length) t.splitText(b - a);
    const m = document.createElement('mark');
    m.className = cls;
    for (const k in attrs) m.setAttribute(k, attrs[k]);
    t.parentNode.insertBefore(m, t); m.appendChild(t); marks.push(m);
  }
  return marks;
}
function unwrapMark(m) {
  const p = m.parentNode; if (!p) return;
  while (m.firstChild) p.insertBefore(m.firstChild, m);
  p.removeChild(m); p.normalize();
}
function wrapHl(h) {
  const marks = wrapRange($('#flow'), h.start, h.end, 'hl hl-' + h.color, { 'data-hid': h.id });
  if (h.note && marks.length) marks[marks.length - 1].classList.add('hn');
}
function rewrapHl(h) { $$('mark[data-hid="' + h.id + '"]', $('#flow')).forEach(unwrapMark); wrapHl(h); }
function selRange() {
  const s = getSelection();
  if (!s || !s.rangeCount || s.isCollapsed) return null;
  const r = s.getRangeAt(0);
  return $('#flow').contains(r.commonAncestorContainer) ? r : null;
}
function hideBars() { $('#selBar').hidden = true; $('#hlBar').hidden = true; R.hlId = null; }
function updateSelBar() {
  const r = selRange(), bar = $('#selBar');
  if (!r) { bar.hidden = true; R.sel = null; return; }
  const flow = $('#flow');
  const a = document.createRange(); a.setStart(flow, 0); a.setEnd(r.startContainer, r.startOffset);
  const start = a.toString().length, text = r.toString();
  if (!text.trim()) { bar.hidden = true; return; }
  R.sel = { start, end: start + text.length, text };
  $('#hlBar').hidden = true;
  $('a[data-sa="web"]', bar).href = 'https://it.wikipedia.org/wiki/Speciale:Ricerca?search=' + encodeURIComponent(text.trim().slice(0, 80));
  bar.hidden = false;
}
function buildBars() {
  const dots = (cur) => Object.keys(HLC).map(c => `<button class="dot ${c === 'sottolinea' ? 'under' : ''} ${cur === c ? 'cur' : ''}" data-c="${c}" ${c === 'sottolinea' ? '' : `style="background:${HLC[c]}"`} aria-label="${c === 'sottolinea' ? 'Sottolinea' : 'Evidenzia in ' + c}"></button>`).join('');
  $('#selBar').innerHTML = dots() + `<span class="fb-sep"></span><button class="ib" data-sa="note" aria-label="Aggiungi una nota">${I.note}</button><button class="ib" data-sa="copy" aria-label="Copia">${I.copy}</button><button class="ib" data-sa="find" aria-label="Cerca nel libro">${I.search}</button><a class="fb-txt" data-sa="web" target="_blank" rel="noopener noreferrer" href="#">Wikipedia</a>`;
  R.dotsHtml = dots;
}
function addHighlight(color, withNote) {
  const s = R.sel; if (!s) return;
  const h = { id: uid(), spine: R.spine, start: s.start, end: s.end, color, note: '', text: s.text.slice(0, 600), ts: Date.now() };
  R.rec.hl.push(h);
  getSelection().removeAllRanges(); $('#selBar').hidden = true; R.sel = null;
  wrapHl(h); queueSave();
  if (withNote) editNote(h.id);
}
async function editNote(id) {
  const h = R.rec.hl.find(x => x.id === id); if (!h) return;
  const v = await textDlg('Nota', h.note || '', 'Testo della nota', true);
  if (v == null) return;
  h.note = v.trim(); h.ts = Date.now();
  if (R.ch && h.spine === R.spine) rewrapHl(h);
  queueSave(); if ($('#reader').classList.contains('drawer-on')) renderDrawer();
}
function deleteHl(id) {
  const h = R.rec.hl.find(x => x.id === id); if (!h) return;
  R.rec.hl = R.rec.hl.filter(x => x.id !== id);
  $$('mark[data-hid="' + id + '"]', $('#flow')).forEach(unwrapMark);
  queueSave(); hideBars(); if ($('#reader').classList.contains('drawer-on')) renderDrawer();
}
function openHlBar(id) {
  const h = R.rec.hl.find(x => x.id === id); if (!h) return;
  R.hlId = id;
  $('#hlBar').innerHTML = R.dotsHtml(h.color) + `<span class="fb-sep"></span><button class="ib" data-ha="note" aria-label="Nota">${I.note}</button><button class="ib" data-ha="copy" aria-label="Copia">${I.copy}</button><button class="ib" data-ha="del" aria-label="Elimina">${I.trash}</button>`;
  $('#hlBar').hidden = false; $('#selBar').hidden = true;
}
function toggleBookmark() {
  const ex = bmHere();
  if (ex) R.rec.bookmarks = R.rec.bookmarks.filter(b => b !== ex);
  else {
    const s = visStart();
    R.rec.bookmarks.push({ id: uid(), spine: R.spine, off: s, label: R.ch.text.slice(s, s + 110).replace(/\s+/g, ' ').trim() || 'Pagina', ts: Date.now() });
  }
  queueSave(); updateChrome(true);
}

/* ---- pannello laterale: indice, ricerca, segnalibri, note ---- */
function openDrawer(tab) {
  closeAa(); R.tab = tab; $('#reader').classList.add('drawer-on'); $('#scrim').hidden = false;
  renderDrawer();
  if (tab === 'search') setTimeout(() => { const i = $('#srIn'); if (i) { i.focus(); i.select(); } }, 260);
}
function closeDrawer() {
  const a = document.activeElement; if (a && a.closest && a.closest('#drawer')) a.blur();   /* chiude anche la tastiera */
  $('#reader').classList.remove('drawer-on'); $('#scrim').hidden = true; }
function tocLabelAt(spine, off) {
  const g = R.rec.cum[spine] + off; let k = -1;
  R.rec.toc.forEach((t, i) => { if (t.g <= g + 2) k = i; });
  return k < 0 ? 'Inizio' : R.rec.toc[k].label;
}
function renderDrawer() {
  const body = $('#dBody'), r = R.rec;
  $$('.dtabs [data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === R.tab));
  if (R.tab === 'toc') {
    const cur = chapInfo(R.Gpos).k;
    body.innerHTML = r.toc.map((t, i) => {
      const nx = r.toc[i + 1];
      const dur = (!nx || nx.level <= t.level) ? `<span class="m">${fmtMin(Math.max(0.01, minutesBetween(t.g, nx ? nx.g : r.totalChars)))}</span>` : '';
      return `<button class="toc-i ${i === cur ? 'cur' : ''}" data-i="${i}" style="padding-left:${18 + t.level * 16}px"><span class="l">${esc(t.label)}</span>${dur}</button>`;
    }).join('');
    const c = $('.toc-i.cur', body); if (c && !R.tocScrolled) { c.scrollIntoView({ block: 'center' }); R.tocScrolled = true; }
  } else if (R.tab === 'search') {
    if (!$('#srIn')) body.innerHTML = `<form class="sr-form" id="srForm"><input id="srIn" class="field" type="search" placeholder="Cerca nel libro" value="${esc(R.searchQ)}" autocomplete="off" enterkeyhint="search" aria-label="Cerca nel libro"></form><div id="srOut">${R.searchHtml || ''}</div>`;
  } else if (R.tab === 'marks') {
    const l = r.bookmarks.slice().sort((a, b) => a.spine - b.spine || a.off - b.off);
    body.innerHTML = l.length ? l.map(b => `<div class="nt-i"><div class="q" data-bm="${b.id}" style="--c:var(--accent)">${esc(b.label)}</div><div class="f"><span>${esc(tocLabelAt(b.spine, b.off))}</span><button class="ib sm" data-delbm="${b.id}" aria-label="Elimina il segnalibro">${I.trash}</button></div></div>`).join('') : `<div class="dempty">Nessun segnalibro.<br>Tocca la bandierina in alto per segnare questa pagina.</div>`;
  } else {
    const l = r.hl.slice().sort((a, b) => a.spine - b.spine || a.start - b.start);
    body.innerHTML = (l.length ? `<div class="dtool"><button class="chip" data-cpall>Copia tutto</button></div>` : '') + (l.length ? l.map(h => `<div class="nt-i"><div class="q" data-hq="${h.id}" style="--c:${h.color === 'sottolinea' ? 'var(--accent)' : HLC[h.color]}">${esc(h.text.replace(/\s+/g, ' ').trim())}</div>${h.note ? `<div class="n" data-hn="${h.id}">${esc(h.note)}</div>` : ''}<div class="f"><span>${esc(tocLabelAt(h.spine, h.start))}</span><span><button class="chip" data-hn="${h.id}">${h.note ? 'Modifica' : 'Nota'}</button> <button class="ib sm" data-hd="${h.id}" aria-label="Elimina">${I.trash}</button></span></div></div>`).join('') : `<div class="dempty">Nessuna evidenziazione.<br>Seleziona del testo per evidenziarlo o aggiungere una nota.</div>`);
  }
}
async function runSearch(q) {
  R.searchQ = q;
  const out = $('#srOut'), tok = ++R.stok;
  if (q.trim().length < 2) { R.searchHtml = '<div class="dempty">Scrivi almeno due lettere.</div>'; out.innerHTML = R.searchHtml; return; }
  const fq = fold(q.trim()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const re = new RegExp(fq, 'g'), res = [], n = R.book.spine.length;
  for (let i = 0; i < n; i++) {
    const t = await R.book.plainText(i);
    if (tok !== R.stok) return;
    const f = fold(t); re.lastIndex = 0; let m;
    while ((m = re.exec(f)) && res.length < 400) {
      if (!m[0].length) { re.lastIndex++; continue; }
      const a = Math.max(0, m.index - 38), b = Math.min(t.length, m.index + m[0].length + 70);
      res.push({ spine: i, off: m.index, len: m[0].length, pre: t.slice(a, m.index), hit: t.slice(m.index, m.index + m[0].length), post: t.slice(m.index + m[0].length, b) });
    }
    if (i % 4 === 3) { out.innerHTML = `<div class="sr-n">Cerco… ${i + 1} di ${n} sezioni</div>`; await sleep(0); }
  }
  R.searchRes = res;
  const c = s => esc(s.replace(/\s+/g, ' '));
  R.searchHtml = `<div class="sr-n">${res.length ? nf(res.length) + (res.length === 400 ? '+' : '') + (res.length === 1 ? ' risultato' : ' risultati') : 'Nessun risultato per «' + esc(q.trim()) + '»'}</div>` + res.map((x, i) => `<button class="sr-i" data-r="${i}"><div class="c">${esc(tocLabelAt(x.spine, x.off))}</div>…${c(x.pre)}<mark>${c(x.hit)}</mark>${c(x.post)}…</button>`).join('');
  out.innerHTML = R.searchHtml;
}
async function jumpToResult(x) {
  if (innerWidth < 900) closeDrawer();
  if (document.activeElement) document.activeElement.blur();
  await goPos(x.spine, x.off);
  await sleep(60);
  if (R.spine !== x.spine) return;
  clearTemp();
  wrapRange($('#flow'), x.off, x.off + x.len, 'sm', { 'data-sm': '1' });
}

/* ---- aspetto del testo ---- */
const LH_STEPS = [1.3, 1.5, 1.7, 1.9], MARGIN_NAMES = ['Stretti', 'Medi', 'Larghi', 'Ampi'];
const fmtLh = v => String(v).replace('.', ',');
const slP = (v, min, max) => ((v - min) / (max - min) * 100).toFixed(1) + '%';
function openAa() { buildAa(); $('#aaPop').hidden = false; $('#scrim').hidden = false; $('#reader').classList.add('aa-on'); }
function closeAa() {
  const rd = $('#reader'), was = !$('#aaPop').hidden;
  $('#aaPop').hidden = true; rd.classList.remove('aa-on');
  if (was && !rd.classList.contains('drawer-on')) $('#scrim').hidden = true;
}
function buildAa() {
  const pop = $('#aaPop');
  const keepOpen = $('.more', pop) && $('.more', pop).open, keepTop = pop.scrollTop;
  const th = [{ id: 'auto', n: 'Auto', bg: 'linear-gradient(105deg,#f8f1e3 50%,#0b0a09 50%)', fg: '#85796a' }].concat(THEMES).map(t => `<button class="th" data-th="${t.id}" aria-pressed="${S.rtheme === t.id}" aria-label="Tema ${t.n}"><span class="th-sw" style="background:${t.bg};color:${t.fg}">Aa</span><span class="th-l">${t.n}</span></button>`).join('');
  const seg = (k, opts) => `<div class="seg" data-seg="${k}">${opts.map(([v, n]) => `<button data-v="${v}" aria-pressed="${S[k] === v}">${n}</button>`).join('')}</div>`;
  const rng = (k, lbl, min, max, step) => `<div class="rng"><label><span>${lbl}</span></label><input class="sl" type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${S[k]}" style="--p:${slP(S[k], min, max)}" aria-label="${lbl}"></div>`;
  pop.innerHTML = `<div class="aa-grab"></div>
  <div class="aa-h"><h2>Aspetto</h2><button data-reset>Ripristina</button></div>
  <div class="ths">${th}</div>
  <div class="sz"><span class="a1">A</span><input class="sl" type="range" data-k="size" min="70" max="220" step="5" value="${S.size}" style="--p:${slP(S.size, 70, 220)}" aria-label="Dimensione del testo"><span class="a2">A</span></div>
  <div class="aa-sec"><div class="sect">Carattere</div><div class="fchips">${FONTS.map(f => `<button data-font="${f.id}" aria-pressed="${curFont().id === f.id}" style="font-family:${f.css}">${f.n}</button>`).join('')}</div></div>
  <div class="cyc">
    <button data-cyc="lh"><span class="k">Interlinea</span><span class="v">${fmtLh(S.lh)}</span></button>
    <button data-cyc="margin"><span class="k">Margini</span><span class="v">${MARGIN_NAMES[S.margin] || 'Medi'}</span></button>
    <button data-cyc="justify"><span class="k">Giustif.</span><span class="v">${S.justify ? 'Sì' : 'No'}</span></button>
  </div>
  <div class="aa-sec"><div class="sect">Effetto pagina</div>${seg('turn', [['sfoglia', 'Scheda'], ['curl', 'Curl'], ['scorri', 'Scorri'], ['dissolvi', 'Dissolvi'], ['nessuno', 'Nessuno']])}</div>
  <details class="more"${keepOpen ? ' open' : ''}><summary>Altre impostazioni</summary>
    <div class="aa-sec"><div class="sect">Disposizione</div>${seg('mode', [['paged', 'Pagine'], ['scroll', 'Scorrimento']])}</div>
    <div class="aa-sec"><div class="sect">Doppia pagina (schermi larghi)</div>${seg('spread', [['auto', 'Automatica'], ['single', 'Singola']])}</div>
    ${rng('bright', 'Luminosità', 30, 100, 1)}
    ${rng('warm', 'Luce calda', 0, 100, 1)}
    <label class="chk"><input type="checkbox" data-k="dropcap" ${S.dropcap ? 'checked' : ''}><span>Capolettera</span></label>
    <label class="chk"><input type="checkbox" data-k="hyphen" ${S.hyphen ? 'checked' : ''}><span>Sillabazione automatica</span></label>
    <label class="chk"><input type="checkbox" data-k="publisher" ${S.publisher ? 'checked' : ''}><span>Stile dell’editore</span></label>
    <label class="chk"><input type="checkbox" data-k="tapNav" ${S.tapNav ? 'checked' : ''}><span>Gira pagina toccando i bordi</span></label>
    <label class="chk"><input type="checkbox" data-k="haptic" ${S.haptic !== false ? 'checked' : ''}><span>Feedback tattile</span></label>
  </details>`;
  pop.scrollTop = keepTop;
}
function setPref(k, v, relayout) {
  S[k] = v; saveS(); applyPrefs();
  if (relayout) relayoutSoon(k === 'publisher');
}
let rlT;
function relayoutSoon(restyle) {
  clearTimeout(rlT);
  rlT = setTimeout(async () => {
    if (!R.ch) return;
    if (R.fx || R.drag || R.busy) { relayoutSoon(restyle); return; }   /* mai durante una piega: il foglio ha le misure di prima */
    const off = R.off; R.skip = true;
    if (restyle) { let st = $('#bookcss'); if (st) st.textContent = S.publisher ? R.ch.css : ''; }
    await layout({ off, cause: 'layout' });
  }, 140);
}

/* ---- altro, velocità, ascolto ---- */
function speedSheet() {
  const s = openSheet('Velocità di lettura', `<p style="margin:0" class="muted">Il tempo che manca alla fine del capitolo e del libro si calcola dalla tua velocità. Adesso è di <b id="spv" style="color:var(--ink)">${S.wpm}</b> parole al minuto.</p>
  <label class="chk"><input type="checkbox" id="spAuto" ${S.wpmAuto ? 'checked' : ''}><span>Calcola da sola mentre leggo</span></label>
  <div class="rng"><label><span>Velocità</span><span id="spv2">${S.wpm} parole/min</span></label><input type="range" id="spR" min="100" max="700" step="10" value="${S.wpm}"></div>
  <button class="btn" id="spReset">Riporta alla stima iniziale</button>`);
  const upd = () => { $('#spv', s).textContent = S.wpm; $('#spv2', s).textContent = S.wpm + ' parole/min'; $('#spR', s).value = S.wpm; saveS(); R.wpm = S.wpm; updateChrome(); };
  $('#spAuto', s).onchange = e => { S.wpmAuto = e.target.checked; saveS(); };
  $('#spR', s).oninput = e => { S.wpm = +e.target.value; S.wpmAuto = false; $('#spAuto', s).checked = false; upd(); };
  $('#spReset', s).onclick = () => { S.wpm = DEF.wpm; S.wpmN = 0; S.wpmAuto = true; $('#spAuto', s).checked = true; upd(); };
}
function moreMenu() {
  const r = R.rec;
  const s = openSheet('Altro', `<div class="menu"><button data-a="info">Informazioni sul libro</button><button data-a="tts">Ascolta ad alta voce</button><button data-a="speed">Velocità di lettura <small>${S.wpm} p/min</small></button><button data-a="cp">Copia note e segnalibri</button><button data-a="fin">${r.finished ? 'Segna come non letto' : 'Segna come finito'}</button><button data-a="stats">Statistiche di lettura</button></div>`);
  s.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    s.close();
    const k = a.dataset.a;
    if (k === 'info') infoSheet(r);
    else if (k === 'tts') TTS.start();
    else if (k === 'speed') speedSheet();
    else if (k === 'cp') copyText(notesText(r));
    else if (k === 'fin') { r.finished = !r.finished; if (r.finished) r.progress = 1; queueSave(); toast(r.finished ? 'Segnato come finito' : 'Segnato come non letto'); }
    else if (k === 'stats') statsSheet();
  });
}
const TTS = {
  on: false, paused: false, tok: 0, rates: [0.8, 1, 1.2, 1.5, 1.8],
  start() {
    if (!('speechSynthesis' in window)) { toast('La lettura ad alta voce non è disponibile su questo dispositivo.'); return; }
    if (S.mode !== 'paged') { toast('Per ascoltare passa alla disposizione a pagine (Aa).', 3600); return; }
    this.on = true; this.paused = false;
    $('#ttsBar').hidden = false; $('#ttsPlay').innerHTML = I.pause; $('#ttsRate').textContent = S.ttsRate + '×';
    setChrome(false); this.speak();
  },
  speak() {
    const syn = window.speechSynthesis, tok = ++this.tok;
    syn.cancel();
    const txt = R.ch.text.slice(pageStart(R.page), pageEnd(R.page)).replace(/\s+/g, ' ').trim();
    if (!txt) { this.advance(tok); return; }
    const u = new SpeechSynthesisUtterance(txt);
    const lang = (R.rec.lang || 'it').toLowerCase();
    u.lang = lang.length === 2 ? lang + (lang === 'it' ? '-IT' : '') : lang;
    const v = (syn.getVoices() || []).find(x => x.lang.toLowerCase().replace('_', '-').startsWith(lang));
    if (v) u.voice = v;
    u.rate = S.ttsRate;
    u.onend = () => { if (tok === TTS.tok && TTS.on && !TTS.paused) TTS.advance(tok); };
    u.onerror = () => { if (tok === TTS.tok && TTS.on && !TTS.paused) TTS.stop(); };
    syn.speak(u);
  },
  async advance(tok) {
    if (R.spine >= R.book.spine.length - 1 && R.page >= R.pages - 1) { this.stop(); return; }
    R.skip = true;
    await next();
    R.skip = true;
    setTimeout(() => { if (this.on && !this.paused && tok === this.tok) this.speak(); }, 150);
  },
  toggle() {
    if (!this.on) return;
    if (this.paused) { this.paused = false; $('#ttsPlay').innerHTML = I.pause; this.speak(); }
    else { this.paused = true; this.tok++; try { speechSynthesis.cancel(); } catch (e) { /* ignora */ } $('#ttsPlay').innerHTML = I.play; }
  },
  rate() {
    const i = this.rates.indexOf(S.ttsRate);
    S.ttsRate = this.rates[(i + 1) % this.rates.length]; saveS();
    $('#ttsRate').textContent = S.ttsRate + '×';
    if (this.on && !this.paused) this.speak();
  },
  stop() {
    if (!this.on && $('#ttsBar').hidden) return;
    this.on = false; this.paused = false; this.tok++;
    try { speechSynthesis.cancel(); } catch (e) { /* ignora */ }
    $('#ttsBar').hidden = true;
  }
};

/* ---- comandi e gesti ---- */
function setChrome(on) {
  if (on && (R.fx || R.drag)) return;   /* la barra non compare sopra un foglio che si sta girando */
  R.chrome = on; $('#reader').classList.toggle('chrome-on', on);
  if (!on) closeAa();
}
let swallowClick = 0;
function bindReader() {
  const rd = $('#reader'), pg = $('#page');
  /* il tocco al centro mostra/nasconde la barra, ma non se serviva a fermare una piega in corso */
  const toggleChrome = () => { if (R.drag || R.fx || Date.now() < swallowClick) return; setChrome(!R.chrome); };
  Object.entries({ bBack: I.back + hapLabel('goal'), bToc: I.list, bSearch: I.search, bMark: I.mark, bMore: I.more, dClose: I.x, ttsStop: I.stop, ttsPlay: I.pause }).forEach(([k, v]) => { $('#' + k).innerHTML = v; });
  buildBars();
  $('#bBack').onclick = closeReader;
  $('#bToc').onclick = () => openDrawer('toc');
  $('#bSearch').onclick = () => openDrawer('search');
  $('#bMark').onclick = toggleBookmark;
  $('#bmCorner').onclick = toggleBookmark;
  $('#bMore').onclick = moreMenu;
  $('#bAa').onclick = () => { if ($('#aaPop').hidden) openAa(); else closeAa(); };
  $('#dClose').onclick = closeDrawer; $('#scrim').onclick = () => { closeDrawer(); closeAa(); };
  $('#footer').onclick = () => { S.footer = (S.footer + 1) % 6; saveS(); updateChrome(); };
  $('#ttsPlay').onclick = () => TTS.toggle(); $('#ttsStop').onclick = () => TTS.stop(); $('#ttsRate').onclick = () => TTS.rate();
  $('#backPill').onclick = () => { if (R.back) { const b = R.back; hideBack(); goPos(b.spine, b.off, { noBack: true }); } };
  $('#scPrev').onclick = () => go(R.spine - 1, { page: 'first', cause: 'jump' });
  $('#scNext').onclick = () => go(R.spine + 1, { page: 'first', cause: 'jump' });

  /* pannello laterale */
  $('.dtabs').addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) { R.tab = t.dataset.tab; if (R.tab === 'search') $('#dBody').textContent = ''; renderDrawer(); if (R.tab === 'search') setTimeout(() => $('#srIn') && $('#srIn').focus(), 50); } });
  const db = $('#dBody');
  db.addEventListener('click', async e => {
    const t = e.target;
    let el;
    if ((el = t.closest('.toc-i'))) { const x = R.rec.toc[+el.dataset.i]; if (innerWidth < 900) closeDrawer(); await goPos(x.spine, x.off); return; }
    if ((el = t.closest('[data-r]'))) { jumpToResult(R.searchRes[+el.dataset.r]); return; }
    if ((el = t.closest('[data-bm]'))) { const b = R.rec.bookmarks.find(x => x.id === el.dataset.bm); if (b) { if (innerWidth < 900) closeDrawer(); goPos(b.spine, b.off); } return; }
    if ((el = t.closest('[data-delbm]'))) { R.rec.bookmarks = R.rec.bookmarks.filter(x => x.id !== el.dataset.delbm); queueSave(); updateChrome(); renderDrawer(); return; }
    if ((el = t.closest('[data-hq]'))) { const h = R.rec.hl.find(x => x.id === el.dataset.hq); if (h) { if (innerWidth < 900) closeDrawer(); goPos(h.spine, h.start); } return; }
    if ((el = t.closest('[data-hn]'))) { editNote(el.dataset.hn); return; }
    if ((el = t.closest('[data-hd]'))) { deleteHl(el.dataset.hd); return; }
    if (t.closest('[data-cpall]')) copyText(notesText(R.rec));
  });
  db.addEventListener('submit', e => { e.preventDefault(); runSearch($('#srIn').value); });
  let srT;
  db.addEventListener('input', e => { if (e.target.id === 'srIn') { clearTimeout(srT); srT = setTimeout(() => runSearch(e.target.value), 380); } });

  /* aspetto */
  const aa = $('#aaPop');
  aa.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.th) { setPref('rtheme', t.dataset.th, false); buildAa(); }
    else if (t.dataset.font) { setPref('font', t.dataset.font, true); buildAa(); }
    else if (t.dataset.cyc) {
      const k = t.dataset.cyc;
      if (k === 'lh') { let i = LH_STEPS.findIndex(v => v > S.lh + 0.001); setPref('lh', LH_STEPS[i < 0 ? 0 : i], true); }
      else if (k === 'margin') setPref('margin', (S.margin + 1) % MARGIN_NAMES.length, true);
      else setPref('justify', !S.justify, true);
      buildAa();
    }
    else if (t.hasAttribute('data-reset')) {
      ['rtheme', 'font', 'size', 'lh', 'margin', 'justify', 'hyphen', 'dropcap'].forEach(k => { S[k] = DEF[k]; });
      saveS(); applyPrefs(); relayoutSoon(); buildAa();
    }
    else if (t.parentNode.dataset.seg) { setPref(t.parentNode.dataset.seg, t.dataset.v, true); buildAa(); }
  });
  aa.addEventListener('input', e => {
    const k = e.target.dataset.k; if (!k) return;
    const v = e.target.type === 'checkbox' ? e.target.checked : +e.target.value;
    if (e.target.type === 'range') e.target.style.setProperty('--p', slP(v, +e.target.min, +e.target.max));
    setPref(k, v, !['bright', 'warm', 'haptic'].includes(k));
  });
  document.addEventListener('pointerdown', e => {
    if (!$('#aaPop').hidden && !e.target.closest('#aaPop,#bAa,#scrim')) closeAa();
    if (!$('#notePop').hidden && !e.target.closest('#notePop,a[data-note],a[data-path]')) { $('#notePop').hidden = true; R.noteA = null; }
  });

  /* cursore */
  const sc = $('#scrub'), tip = $('#scrubTip');
  const showTip = () => {
    const G = sc.value / 1000 * R.rec.totalChars, i = chapInfo(G);
    tip.hidden = false; tip.textContent = `${i.label} · ${Math.round(sc.value / 10)}%`;
    tip.style.left = clamp(8 + (sc.value / 1000) * (sc.clientWidth - 16), 60, sc.clientWidth - 60) + 'px';
  };
  let lastV = null;
  sc.addEventListener('input', () => {
    /* un colpetto ogni volta che il cursore passa sopra il trattino di un capitolo */
    const v = +sc.value;
    if (lastV !== null && v !== lastV && R.tickPos) {
      const a = Math.min(lastV, v), b = Math.max(lastV, v);
      if (R.tickPos.some(p => p >= a && p <= b)) haptic('tap');
    }
    lastV = v;
  });
  sc.addEventListener('pointerdown', () => { lastV = +sc.value; });
  sc.addEventListener('change', () => { lastV = null; });
  sc.addEventListener('input', () => { R.dragging = true; sc.style.setProperty('--p', (sc.value / 10) + '%'); showTip(); });
  const release = async () => {
    if (!R.dragging || !R.rec) return;
    R.dragging = false; tip.hidden = true; lastV = null;
    const t = spineAtG(sc.value / 1000 * R.rec.totalChars);
    await goPos(t.spine, t.off);
  };
  sc.addEventListener('change', release);
  /* iPhone a volte non manda «change» quando si alza il dito: il rilascio va ascoltato direttamente */
  ['pointerup', 'touchend', 'touchcancel'].forEach(ev => sc.addEventListener(ev, () => setTimeout(release, 80), { passive: true }));

  /* pagina */
  pg.addEventListener('click', e => {
    R.lastAct = Date.now();
    if (R.drag) return;
    if (getSelection().toString().trim()) return;
    const mk = e.target.closest('mark.hl');
    if (mk) { openHlBar(mk.dataset.hid); return; }
    hideBars();
    const a = e.target.closest('a[data-path]');
    if (a) { onLink(a); return; }
    if (e.target.closest('a[href]')) return;
    if (S.mode === 'paged' && S.tapNav) {
      const r = pg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      if (x < 0.27) prev(); else if (x > 0.73) next(); else toggleChrome();
    } else toggleChrome();
  });
  rd.addEventListener('click', e => {
    if (e.target === rd) {
      const x = e.clientX / rd.clientWidth;
      if (S.mode === 'paged' && S.tapNav && x < 0.2) prev(); else if (S.mode === 'paged' && S.tapNav && x > 0.8) next(); else toggleChrome();
    }
  });
  let tx = 0, ty = 0, tt = 0, drag = null, lastX = 0, lastT = 0, vx = 0, swiped = false, dragFrame = 0, pendingDrag = null, tid = null;
  const canDrag = () => S.mode === 'paged' && (S.turn === 'sfoglia' || S.turn === 'curl') && !reduceMotion() && !R.busy && R.ch;
  const touchOf = list => { for (const t of list) if (t.identifier === tid) return t; return null; };   /* si segue un solo dito, sempre lo stesso */
  // Render at most once per display frame: touch hardware can emit more
  // move events than the browser can paint, which otherwise wastes main-thread work.
  // Il foglio non salta sotto il dito: parte sempre dal bordo e raggiunge la
  // posizione del dito con un avvicinamento morbido (esponenziale, indipendente
  // dal frame rate). drag.tx/drag.tl sono il bersaglio, drag.x/lift ciò che si vede.
  const FOLLOW_TAU = 90;
  let followRaf = 0, followT = 0;
  const followStep = now => {
    followRaf = 0;
    if (!drag) return;
    const dt = Math.min(50, followT ? now - followT : 16); followT = now;
    /* nei primi istanti l'avvicinamento è più lento: se si parte dal centro della pagina il foglio scivola dal bordo fino al dito, senza strappo */
    const tau = drag.cu ? FOLLOW_TAU + 130 * Math.exp(-(now - drag.t0) / 260) : FOLLOW_TAU;
    const k = 1 - Math.exp(-dt / tau);
    const ex = drag.tx - drag.x;
    const nx = Math.abs(ex) < 0.25 ? drag.tx : drag.x + ex * k;
    let more = nx !== drag.tx;
    if (drag.cu) {
      const el = drag.tl - drag.cu.lift;
      drag.cu.lift = Math.abs(el) < 0.25 ? drag.tl : drag.cu.lift + el * k;
      if (drag.cu.lift !== drag.tl) more = true;
    }
    cardSet(drag, nx);
    if (more) followRaf = requestAnimationFrame(followStep); else followT = 0;
  };
  const paintDrag = () => {
    dragFrame = 0;
    if (!drag || !pendingDrag) return;
    const p = pendingDrag; pendingDrag = null;
    const w = drag.w, off = p.dx - Math.sign(p.dx) * 10;
    /* td: posizione «a spostamento», usata solo per decidere se completare o annullare al rilascio */
    drag.td = drag.fwd ? clamp(Math.min(0, off), -w, 0) : clamp(Math.max(0, off) - w, -w, 0);
    if (drag.cu) {
      /* curl: il punto di presa della piega segue la posizione ASSOLUTA del dito (non solo lo spostamento),
         quindi anche partendo dal centro il bordo arriva sotto il dito; l'ingresso è ammorbidito da followStep */
      const hand = clamp(p.clientX - drag.rdLeft, 0, w);
      const prog = (drag.fwd ? w - hand : hand) / (2 * w);
      drag.tx = drag.fwd ? -prog * w : -(1 - prog) * w;
    } else drag.tx = drag.td;
    if (drag.cu) drag.tl = p.clientY - drag.cu.startClientY;
    if (!followRaf) { followT = 0; followRaf = requestAnimationFrame(followStep); }
  };
  /* Il browser consegna move/end al nodo da cui il tocco è partito. Se quel nodo viene tolto dalla pagina (cambio di capitolo:
     il testo sotto il dito viene sostituito) gli eventi non arrivano più a #page e il foglio restava bloccato a metà.
     Per questo i listener di move/end/cancel si agganciano al nodo toccato e sopravvivono anche se viene staccato. */
  let touchNode = null;
  const unbindTouch = () => {
    if (!touchNode) return;
    touchNode.removeEventListener('touchmove', onTouchMove); touchNode.removeEventListener('touchend', onTouchEnd); touchNode.removeEventListener('touchcancel', onTouchCancel);
    touchNode = null;
  };
  const bindTouch = node => {
    unbindTouch(); touchNode = node;
    node.addEventListener('touchmove', onTouchMove, { passive: false }); node.addEventListener('touchend', onTouchEnd, { passive: true }); node.addEventListener('touchcancel', onTouchCancel, { passive: true });
  };
  pg.addEventListener('touchstart', e => {
    bindTouch(e.target);
    if (e.touches.length > 1) {
      /* un secondo dito: il gesto di sfoglio si annulla (il foglio torna a posto) e il tocco non vale più come tap o swipe */
      if (drag) endDrag(true);
      tid = null; swiped = true;
      return;
    }
    const t = e.changedTouches[0]; tid = t.identifier; tx = lastX = t.clientX; ty = t.clientY; tt = lastT = Date.now(); vx = 0; swiped = false;
    /* un tocco che ferma una piega in corso serve solo a fermarla: niente tap-zona né barra che compare al rilascio */
    if (R.fx) swallowClick = Date.now() + 600;
    stopFx();
    if (!drag && !R.fx && !R.busy) sweepTurn();      /* eventuali fogli orfani vengono tolti prima di ogni nuovo gesto */
  }, { passive: true });
  function onTouchMove(e) {
    if (e.touches.length > 1 || getSelection().toString().trim()) return;
    const t = touchOf(e.changedTouches); if (!t) return;
    const dx = t.clientX - tx, dy = t.clientY - ty, now = Date.now();
    if (now > lastT) { const inst = (t.clientX - lastX) / (now - lastT); vx = vx === 0 ? inst : 0.45 * vx + 0.55 * inst; }
    lastX = t.clientX; lastT = now;
    if (!drag) {
      if (!canDrag() || Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      const fwd = dx < 0, to = R.page + (fwd ? 1 : -1);
      const edge = to < 0 || to > R.pages - 1, ns = R.spine + (fwd ? 1 : -1);   /* oltre il bordo: cambio di capitolo, con lo stesso effetto */
      if (edge && (ns < 0 || ns > R.book.spine.length - 1)) return;
      hideBack(); clearTemp(); hideBars(); if (R.chrome) setChrome(false);
      try { drag = edge ? chapBegin(fwd ? 1 : -1, { clientY: ty }) : cardBegin(R.page, to, { clientY: ty }); }
      catch (err) { console.error(err); drag = null; R.drag = null; sweepTurn(); swiped = true; return; }
      R.drag = drag; drag.x0 = dx; drag.tx = drag.td = drag.x; drag.tl = 0; drag.t0 = performance.now(); drag.rdLeft = rd.getBoundingClientRect().left; followT = 0; swiped = true;
    }
    pendingDrag = { dx, clientX: t.clientX, clientY: t.clientY };
    if (!dragFrame) dragFrame = requestAnimationFrame(paintDrag);
    if (e.cancelable) e.preventDefault();
  }
  function endDrag(cancel) {
    if (!drag) return;
    if (dragFrame) { cancelAnimationFrame(dragFrame); dragFrame = 0; paintDrag(); }
    const d = drag; drag = null; R.drag = null; pendingDrag = null;
    if (followRaf) { cancelAnimationFrame(followRaf); followRaf = 0; }
    const tx = d.td != null ? d.td : d.x;      /* la decisione usa dove è il dito, l'animazione parte da ciò che si vede */
    const progress = d.fwd ? -tx / d.w : (tx + d.w) / d.w;
    /* la velocità conta solo se il dito era ancora in movimento al rilascio: se si è fermato, un vecchio valore non deve far scattare la pagina */
    const v = Date.now() - lastT > 90 ? 0 : vx;
    const flick = d.fwd ? v < -0.35 : v > 0.35, back = d.fwd ? v > 0.35 : v < -0.35;
    const commit = !cancel && !back && (progress > 0.28 || flick);
    const target = commit ? (d.fwd ? -d.w : 0) : (d.fwd ? 0 : -d.w);
    const dur = clamp(Math.abs(target - d.x) / d.w * 380 + 120, 140, 380);
    const run = (ok = true) => {
      const c = commit && ok, tg = c ? (d.fwd ? -d.w : 0) : (d.fwd ? 0 : -d.w);
      cardAnimate(d, tg, dur, c, () => { if (c && !d.chap) setPage(d.to, { instant: true }); });
    };
    if (d.chap) Promise.race([d.chap.ready.then(() => true), sleep(5000).then(() => false)]).then(run); else run();   /* capitolo: si anima solo a caricamento finito (o dopo 5 s torna indietro) */
  }
  function onTouchEnd(e) {
    const t = touchOf(e.changedTouches); if (!t) return;
    tid = null; unbindTouch();
    if (drag) { endDrag(false); return; }
    if (swiped || S.mode !== 'paged' || getSelection().toString().trim()) return;
    const dx = t.clientX - tx, dy = t.clientY - ty;
    if (Math.abs(dx) > 55 && Math.abs(dy) < 60 && Date.now() - tt < 700) { dx < 0 ? next() : prev(); }
  }
  function onTouchCancel() { tid = null; unbindTouch(); endDrag(true); }
  /* rete di sicurezza: se il rilascio non arriva al foglio (dito uscito dallo schermo, gesto di sistema), si chiude comunque */
  document.addEventListener('touchend', e => { if (drag && e.touches.length === 0) { tid = null; unbindTouch(); endDrag(false); } }, { passive: true, capture: true });
  document.addEventListener('touchcancel', () => { if (drag) { tid = null; unbindTouch(); endDrag(true); } }, { passive: true, capture: true });
  window.addEventListener('blur', () => { if (drag) { tid = null; endDrag(true); } });
  /* app in secondo piano o schermo ruotato a metà piega: il gesto si chiude, il foglio non resta a metà */
  document.addEventListener('visibilitychange', () => { if (document.hidden) { tid = null; endDrag(true); stopFx(); } });
  window.addEventListener('orientationchange', () => { tid = null; endDrag(true); });
  pg.addEventListener('wheel', e => {
    if (S.mode !== 'paged') return;
    e.preventDefault();
    if (R.drag) return;
    const now = Date.now(); if (now - R.wheelT < 380) return;
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(d) < 8) return;
    R.wheelT = now; d > 0 ? next() : prev();
  }, { passive: false });
  let scT;
  pg.addEventListener('scroll', () => { if (S.mode !== 'scroll') return; clearTimeout(scT); scT = setTimeout(() => onPos('turn'), 160); }, { passive: true });

  /* selezione */
  let selT;
  document.addEventListener('selectionchange', () => { if (!R.rec || rd.hidden) return; clearTimeout(selT); selT = setTimeout(updateSelBar, 200); });
  $('#selBar').addEventListener('click', e => {
    const c = e.target.closest('[data-c]'); if (c) { addHighlight(c.dataset.c); return; }
    const a = e.target.closest('[data-sa]'); if (!a || !R.sel) return;
    if (a.dataset.sa === 'note') addHighlight('giallo', true);
    else if (a.dataset.sa === 'copy') { copyText(R.sel.text); getSelection().removeAllRanges(); $('#selBar').hidden = true; }
    else if (a.dataset.sa === 'find') { const q = R.sel.text.trim().slice(0, 60); getSelection().removeAllRanges(); $('#selBar').hidden = true; R.searchQ = q; R.searchHtml = ''; openDrawer('search'); const i = $('#srIn'); if (i) i.value = q; runSearch(q); }
  });
  $('#hlBar').addEventListener('click', e => {
    const h = R.rec.hl.find(x => x.id === R.hlId); if (!h) return;
    const c = e.target.closest('[data-c]');
    if (c) { h.color = c.dataset.c; rewrapHl(h); queueSave(); openHlBar(h.id); return; }
    const a = e.target.closest('[data-ha]'); if (!a) return;
    if (a.dataset.ha === 'note') { hideBars(); editNote(h.id); }
    else if (a.dataset.ha === 'copy') copyText(h.text);
    else if (a.dataset.ha === 'del') deleteHl(h.id);
  });

  /* tastiera */
  document.addEventListener('keydown', e => {
    R.lastAct = Date.now();
    if (e.key === 'Escape') {
      const last = $('#sheetHost').lastElementChild;
      if (last && last.close) { last.close(); return; }
    }
    if (rd.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && e.key !== 'Escape') return;
    if ($('#sheetHost').children.length) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); next(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); prev(); }
    else if (k === 'ArrowDown' && S.mode === 'scroll') { e.preventDefault(); $('#page').scrollBy({ top: 80 }); }
    else if (k === 'ArrowUp' && S.mode === 'scroll') { e.preventDefault(); $('#page').scrollBy({ top: -80 }); }
    else if (k === 'Home') { goPos(0, 0); }
    else if (k === 'End') { const t = spineAtG(R.rec.totalChars - 1); goPos(t.spine, t.off); }
    else if (k === 't' || k === 'T') openDrawer('toc');
    else if (k === 'f' || k === 'F' || k === '/') { e.preventDefault(); openDrawer('search'); }
    else if (k === 'b' || k === 'B') toggleBookmark();
    else if (k === 'a' || k === 'A') $('#bAa').click();
    else if (k === 'Escape') {
      if (R.hlId || !$('#selBar').hidden) hideBars();
      else if (rd.classList.contains('drawer-on')) closeDrawer();
      else if (!$('#aaPop').hidden) closeAa();
      else if (!$('#notePop').hidden) $('#notePop').hidden = true;
      else setChrome(!R.chrome);
    }
  });
  ['pointerdown', 'touchstart'].forEach(ev => rd.addEventListener(ev, () => { R.lastAct = Date.now(); }, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { R.skip = true; saveNow(); saveSNow(); } else R.lastT = performance.now(); });
  window.addEventListener('pagehide', () => { saveSNow(); saveNow(); });
  new ResizeObserver(() => {
    if (!R.rec || rd.hidden) return;
    const w = rd.clientWidth, h = rd.clientHeight;
    if (w !== R.rw || h !== R.rh) { R.rw = w; R.rh = h; relayoutSoon(); }
  }).observe(rd);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!rd.hidden) { if (S.rtheme === 'auto') applyPrefs(); } else syncStatusBar(null); /* chiaro/scuro del telefono: la barra va riletta */ });
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { if (R.ch) relayoutSoon(); });
}

/* ======================= backup: esporta e importa ======================= */
const BK_FORMAT = 1;
const BK_USER = ['rtl', 'fit', 'pos', 'progress', 'readSecs', 'finished', 'finishedAt', 'opened', 'shelves', 'bookmarks', 'hl'];
const bkUser = b => { const o = { id: b.id, title: b.title, author: b.author, size: b.size }; for (const k of BK_USER) if (b[k] !== undefined) o[k] = b[k]; return o; };
const bkSize = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function bkSaveBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function bkDeliver(blob, name) {
  const f = new File([blob], name, { type: 'application/zip' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f], title: name }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  bkSaveBlob(blob, name); return true;
}

function exportSheet() {
  let full = false;
  const tot = books.reduce((a, b) => a + (b.size || 0), 0);
  const s = openSheet('Esporta backup', `<div class="seg" id="bkSeg"><button data-f="0" aria-pressed="true">Solo dati</button><button data-f="1" aria-pressed="false">Completo con EPUB</button></div>
    <p class="muted" id="bkDesc" style="margin:0"></p>
    <div class="row end"><button class="btn" data-no>Annulla</button><button class="btn primary" data-go>Esporta</button></div>`);
  const desc = () => { $('#bkDesc', s).textContent = full
    ? `Impostazioni, statistiche, progressi, segnalibri, evidenziazioni, note e i ${books.length} ${plural(books.length, 'libro', 'libri')} in EPUB. Il file pesa circa ${bkSize(tot)}: su iPhone, con molti libri, può richiedere memoria e tempo.`
    : 'Impostazioni, statistiche, progressi, segnalibri, evidenziazioni e note. Pochi KB: va bene per il backup di ogni giorno. Gli EPUB non sono inclusi.'; };
  desc();
  $('#bkSeg', s).onclick = e => { const b = e.target.closest('button'); if (!b) return; full = b.dataset.f === '1'; $$('#bkSeg button', s).forEach(x => x.setAttribute('aria-pressed', x === b)); desc(); };
  $('[data-no]', s).onclick = () => s.close();
  $('[data-go]', s).onclick = () => { s.close(); exportBackup(full); };
}

async function exportBackup(full) {
  if (!window.JSZip) { toast('Componente zip non disponibile.'); return; }
  try {
    await saveNow(); saveSNow();
    const zip = new JSZip();
    zip.file('manifest.json', JSON.stringify({ app: 'goread', format: BK_FORMAT, mode: full ? 'full' : 'data', created: new Date().toISOString(), books: books.length }));
    zip.file('settings.json', JSON.stringify(S));
    zip.file('books.json', JSON.stringify(books.map(bkUser)));
    const skipped = [];
    if (full) {
      let i = 0;
      for (const b of books) {
        toast(`Preparo i libri… ${++i} di ${books.length}`, 0);
        const rec = Object.assign({}, b); delete rec.cover; delete rec.cum;
        /* si legge tutto subito: su iPhone un Blob salvato può risultare illeggibile e non deve far fallire l'intero backup */
        if (b.cover) {
          try {
            const img = await new Response(b.cover).arrayBuffer();
            rec.coverType = b.cover.type || 'image/jpeg'; zip.file(`books/${b.id}/cover`, img, { compression: 'STORE' });
          } catch (e) { console.warn('copertina non leggibile', b.title, e); }
        }
        zip.file(`books/${b.id}/record.json`, JSON.stringify(rec));
        try {
          let buf = await DB.file(b.id);
          if (buf instanceof Blob) buf = await new Response(buf).arrayBuffer();
          if (!buf) throw new Error('file assente');
          zip.file(`books/${b.id}/book.epub`, buf, { compression: 'STORE' });
        } catch (e) { console.warn('EPUB non leggibile', b.title, e); skipped.push(b.title); }
        await sleep(0);
      }
    }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } }, m => toast(`Creo il backup… ${Math.round(m.percent)}%`, 0));
    $('#toast').classList.remove('on');
    const name = `goread-backup-${dayKey()}${full ? '-completo' : ''}.zip`;
    /* il pulsante dà un nuovo gesto dell'utente: serve al foglio di condivisione di iPhone */
    const s = openSheet('Backup pronto', `<p class="muted" style="margin:0"><b>${esc(name)}</b><br>${bkSize(blob.size)}</p>${skipped.length ? `<p style="margin:0"><b>Attenzione:</b> questi libri non sono nel backup perché il file non si legge: ${esc(skipped.join(', '))}</p>` : ''}<div class="row end"><button class="btn" data-no>Chiudi</button><button class="btn primary" data-go>${navigator.canShare ? 'Condividi o salva' : 'Scarica'}</button></div>`);
    $('[data-no]', s).onclick = () => s.close();
    $('[data-go]', s).onclick = async () => { if (await bkDeliver(blob, name)) s.close(); };
  } catch (e) { console.error(e); toast('Non sono riuscito a creare il backup: ' + ((e && e.message) || e), 6500); }
}

async function openBackup(file) {
  let zip, man, imp, bs;
  try {
    zip = await JSZip.loadAsync(file);
    man = JSON.parse(await zip.file('manifest.json').async('string'));
    if (man.app !== 'goread') throw new Error('x');
    imp = JSON.parse(await zip.file('settings.json').async('string'));
    bs = JSON.parse(await zip.file('books.json').async('string'));
    if (!Array.isArray(bs) || !imp || typeof imp !== 'object') throw new Error('x');
  } catch (e) { toast('Questo file non è un backup di GoRead.', 5000); return; }
  if (man.format > BK_FORMAT) { toast('Il backup arriva da una versione più recente di GoRead.', 6000); return; }
  const find = ub => books.find(b => b.id === ub.id) || books.find(b => b.title === ub.title && b.author === ub.author && b.size === ub.size);
  const hasEpub = ub => !!zip.file(`books/${ub.id}/book.epub`) && !!zip.file(`books/${ub.id}/record.json`);
  const nHl = bs.reduce((a, b) => a + (b.hl ? b.hl.length : 0), 0), nBm = bs.reduce((a, b) => a + (b.bookmarks ? b.bookmarks.length : 0), 0);
  const nDays = Object.keys(imp.days || {}).filter(k => imp.days[k] > 0).length;
  const have = bs.filter(find).length, restorable = bs.filter(b => !find(b) && hasEpub(b)).length, missing = bs.length - have - restorable;
  const sum = `${bs.length} ${plural(bs.length, 'libro', 'libri')}, ${nHl} ${plural(nHl, 'evidenziazione', 'evidenziazioni')}, ${nBm} ${plural(nBm, 'segnalibro', 'segnalibri')}, ${nDays} ${plural(nDays, 'giorno', 'giorni')} di lettura`;
  const when = man.created ? new Date(man.created).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  let replace = false;
  const MD = ['Tiene ciò che hai già e aggiunge o aggiorna ciò che manca: giorni e sessioni di lettura (vale il valore più alto), raccolte, segnalibri, evidenziazioni, note e avanzamento più recente. Le tue impostazioni restano come sono.',
    'Le impostazioni e le statistiche diventano quelle del backup. Per i libri presenti nel backup, anche progresso, segnalibri, evidenziazioni e note vengono sostituiti. I libri non presenti nel backup restano come sono: nessun libro viene eliminato.'];
  const s = openSheet('Importa backup', `<p style="margin:0"><b>${esc(sum)}</b>${when ? `<br><span class="muted">Backup del ${esc(when)}, ${man.mode === 'full' ? 'completo con EPUB' : 'solo dati'}</span>` : ''}</p>
    <p class="muted" style="margin:0;font-size:14px">${have} ${plural(have, 'libro presente', 'libri presenti')} in libreria${restorable ? `, ${restorable} da ripristinare dal file` : ''}${missing ? `, ${missing} non ${plural(missing, 'trovato', 'trovati')}: ${plural(missing, 'i suoi dati verranno saltati', 'i loro dati verranno saltati')}` : ''}.</p>
    <div class="seg" id="bkSeg"><button data-r="0" aria-pressed="true">Unisci</button><button data-r="1" aria-pressed="false">Sostituisci tutto</button></div>
    <p class="muted" id="bkDesc" style="margin:0;font-size:14px">${MD[0]}</p>
    <div class="row end"><button class="btn" data-no>Annulla</button><button class="btn primary" data-go>Importa</button></div>`);
  $('#bkSeg', s).onclick = e => { const b = e.target.closest('button'); if (!b) return; replace = b.dataset.r === '1'; $$('#bkSeg button', s).forEach(x => x.setAttribute('aria-pressed', x === b)); $('#bkDesc', s).textContent = MD[+replace]; };
  $('[data-no]', s).onclick = () => s.close();
  $('[data-go]', s).onclick = async () => {
    $('[data-go]', s).disabled = true; $('[data-no]', s).disabled = true;
    try { const r = await applyBackup(zip, imp, bs, replace, find, hasEpub); s.close(); backupDone(r); }
    catch (e) { console.error(e); s.close(); toast('Importazione non riuscita: ' + ((e && e.message) || e), 6500); }
  };
}

const bkMax = (a, b) => { const o = Object.assign({}, a || {}); for (const k in (b || {})) { const v = +b[k]; if (v > (+o[k] || 0)) o[k] = v; } return o; };
const bkUnion = (a, b, key) => { const o = (a || []).slice(), seen = new Set(o.map(key)); for (const x of (b || [])) { const k = key(x); if (!seen.has(k)) { seen.add(k); o.push(x); } } return o; };
function bkMergeBook(l, u) {
  const newer = (u.opened || 0) > (l.opened || 0);
  if (newer && u.pos && u.pos.spine < l.spineChars.length) { l.pos = u.pos; l.progress = u.progress || 0; l.opened = u.opened; l.finished = !!u.finished; l.finishedAt = u.finishedAt; }
  else if (!l.finishedAt && u.finishedAt && l.finished && u.finished) l.finishedAt = u.finishedAt;
  l.readSecs = Math.max(l.readSecs || 0, u.readSecs || 0);
  l.shelves = bkUnion(l.shelves, u.shelves, x => x);
  l.bookmarks = bkUnion(l.bookmarks, u.bookmarks, m => m.id).filter((m, i, a) => a.findIndex(n => n.spine === m.spine && n.off === m.off) === i);
  l.hl = bkUnion(l.hl, u.hl, h => h.id);
}
function bkReplaceBook(l, u) {
  if (u.pos && u.pos.spine < l.spineChars.length) l.pos = u.pos;
  l.progress = u.progress || 0; l.readSecs = u.readSecs || 0; l.finished = !!u.finished; l.finishedAt = u.finishedAt; l.opened = u.opened || 0;
  l.shelves = (u.shelves || []).slice(); l.bookmarks = (u.bookmarks || []).slice(); l.hl = (u.hl || []).slice();
}
async function applyBackup(zip, imp, bs, replace, find, hasEpub) {
  const rep = { merged: 0, restored: 0, missing: [] }, touched = new Set();
  for (const u of bs) {
    let l = find(u);
    if (!l && hasEpub(u)) {
      const rec = JSON.parse(await zip.file(`books/${u.id}/record.json`).async('string'));
      const cf = zip.file(`books/${u.id}/cover`);
      if (cf) rec.cover = new Blob([await cf.async('arraybuffer')], { type: rec.coverType || 'image/jpeg' });
      delete rec.coverType;
      await DB.putFile(rec.id, await zip.file(`books/${u.id}/book.epub`).async('arraybuffer'));
      await DB.put(prep(rec)); books.push(rec); rep.restored++; touched.add(rec.id); continue;
    }
    if (!l) { rep.missing.push(u.title); continue; }
    if (replace) bkReplaceBook(l, u); else bkMergeBook(l, u);
    await DB.put(l); rep.merged++; touched.add(l.id);
  }
  const oldShelves = S.shelves.slice(), ish = Array.isArray(imp.shelves) ? imp.shelves.filter(x => x && x.id && x.name) : [];
  if (replace) {
    for (const k of Object.keys(DEF)) if (k in imp && typeof imp[k] === typeof DEF[k]) S[k] = imp[k]; else S[k] = DEF[k];
    S.demoDone = true;
    /* le raccolte usate dai libri non toccati non devono sparire */
    S.shelves = bkUnion(ish, oldShelves.filter(sh => books.some(b => !touched.has(b.id) && b.shelves.includes(sh.id))), x => x.id);
  } else {
    S.days = bkMax(S.days, imp.days); S.sess = bkMax(S.sess, imp.sess);
    S.shelves = bkUnion(S.shelves, ish, x => x.id);
    S.recentQ = bkUnion(S.recentQ, Array.isArray(imp.recentQ) ? imp.recentQ : [], x => x).slice(0, 10);
  }
  S.days = S.days || {}; S.sess = S.sess || {}; S.recentQ = Array.isArray(S.recentQ) ? S.recentQ : []; S.shelves = S.shelves || [];
  saveSNow(); renderLibrary();
  return rep;
}
function backupDone(r) {
  const n = r.merged + r.restored;
  if (!r.missing.length) { toast(`Importazione completata: ${n} ${plural(n, 'libro aggiornato', 'libri aggiornati')}${r.restored ? `, ${r.restored} ripristinati dal file` : ''}.`, 5000); return; }
  const s = openSheet('Importazione completata', `<p style="margin:0">Statistiche e impostazioni importate. ${n} ${plural(n, 'libro aggiornato', 'libri aggiornati')}${r.restored ? ` (${r.restored} ripristinati dal file)` : ''}.</p>
    <p class="muted" style="margin:0;font-size:14px">${r.missing.length} ${plural(r.missing.length, 'libro non è in libreria, quindi i suoi segnalibri e le sue note sono stati saltati', 'libri non sono in libreria, quindi i loro segnalibri e le loro note sono stati saltati')}. Aggiungi gli EPUB e importa di nuovo lo stesso backup con «Unisci»:</p>
    <ul style="margin:0;padding-left:20px;font-size:14px">${r.missing.slice(0, 12).map(t => `<li>${esc(t)}</li>`).join('')}${r.missing.length > 12 ? `<li>…e altri ${r.missing.length - 12}</li>` : ''}</ul>
    <div class="row end"><button class="btn primary" data-ok>Ho capito</button></div>`);
  $('[data-ok]', s).onclick = () => s.close();
}

/* ======================= avvio ======================= */
async function boot() {
  await DB.init();
  if (!DB.db) setTimeout(() => toast('L’archivio del browser non è disponibile: i libri restano solo finché questa pagina è aperta.', 6000), 800);
  try { books = (await DB.all()).map(prep); } catch (e) { console.error(e); books = []; }
  bindLibrary(); bindBookPage(); bindReader();
  renderLibrary();
  if (!books.length && !S.demoDone) await addDemo();
  window.__goread = { R, S, get books() { return books; }, openReader, next, prev, footerText, chapInfo };
}
/* niente zoom: pizzico, doppio tocco, gesti Safari e Ctrl+rotellina */
['gesturestart','gesturechange','gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault()));
document.addEventListener('touchmove', e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
document.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
boot();
