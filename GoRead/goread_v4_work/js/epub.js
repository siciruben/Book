/* GoRead · parser EPUB (zip, OPF, indice, capitoli sanificati) e libro di esempio */
(function (global) {
'use strict';
const XLINK = 'http://www.w3.org/1999/xlink';
const dirOf = p => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i + 1); };
const dec = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
function norm(p) { const o = []; for (const s of p.split('/')) { if (s === '..') o.pop(); else if (s && s !== '.') o.push(s); } return o.join('/'); }
function resolve(base, href) {
  href = String(href || '');
  const i = href.indexOf('#');
  let path = i < 0 ? href : href.slice(0, i);
  const frag = i < 0 ? '' : dec(href.slice(i + 1));
  path = dec(path);
  if (!path) return { path: base, frag };
  if (path.startsWith('/')) return { path: norm(path), frag };
  return { path: norm(dirOf(base) + path), frag };
}
const ln = e => e.localName.split(':').pop();
const byLocal = (root, name) => Array.from(root.getElementsByTagName('*')).filter(e => ln(e) === name);
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', css: 'text/css' };
const guessMime = p => MIME[(p.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
function parseXml(str) {
  let d = new DOMParser().parseFromString(str, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) d = new DOMParser().parseFromString(str, 'text/html');
  return d;
}
function parseXhtml(str) {
  let d = new DOMParser().parseFromString(str, 'application/xhtml+xml');
  if (d.getElementsByTagName('parsererror').length) d = new DOMParser().parseFromString(str, 'text/html');
  return d;
}
const plainFromHtml = s => { try { return (new DOMParser().parseFromString(s, 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) { return s; } };

/* ---- CSS dell'editore: si tengono solo le proprietà tipografiche, ristrette al libro ---- */
const KEEP = new Set(['font-style', 'font-weight', 'font-variant-caps', 'font-variant-numeric', 'text-align', 'text-indent', 'text-transform', 'letter-spacing', 'text-decoration-line', 'vertical-align', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right', 'padding-left', 'padding-right', 'list-style-type', 'white-space', 'white-space-collapse', 'text-wrap-mode', 'display', 'font-size']);
const REL = /^-?\d*\.?\d+(em|rem|%|ex)$|^0$/;
function okDecl(p, v) {
  v = v.replace(/!important/i, '').trim();
  if (!v || !KEEP.has(p)) return null;
  if (/^(margin|padding)-/.test(p)) return REL.test(v) && !v.startsWith('-') ? v : null;
  if (p === 'font-size') return /^(\d*\.?\d+)(em|rem|%)$|^(smaller|larger|small|x-small|xx-small|large|x-large|xx-large)$/.test(v) ? v : null;
  if (p === 'display') return /^(none|block|inline|inline-block|list-item)$/.test(v) ? v : null;
  if (p === 'text-indent') return /^-?\d*\.?\d+(em|rem|%)$|^0$/.test(v) ? v : null;
  if (p === 'letter-spacing') return /^-?\d*\.?\d+(em|rem)$|^normal$/.test(v) ? v : null;
  if (p === 'vertical-align') return /^(super|sub|baseline|middle|top|bottom)$/.test(v) ? v : null;
  return /url\(|expression/i.test(v) ? null : v;
}
function filterDecl(str) {
  const out = [];
  for (const d of String(str).split(';')) {
    const i = d.indexOf(':'); if (i < 0) continue;
    const p = d.slice(0, i).trim().toLowerCase(), v = okDecl(p, d.slice(i + 1));
    if (v) out.push(p + ':' + v);
  }
  return out.join(';');
}
function scopeCss(css) {
  if (!css || !css.trim()) return '';
  const st = document.createElement('style');
  st.media = 'print';
  st.textContent = css;
  document.head.appendChild(st);
  let out = '';
  try {
    for (const rule of Array.from(st.sheet.cssRules)) {
      if (rule.type !== 1) continue;
      const decl = [];
      for (let i = 0; i < rule.style.length; i++) {
        const p = rule.style[i], v = okDecl(p, rule.style.getPropertyValue(p));
        if (v) decl.push(p + ':' + v);
      }
      if (!decl.length) continue;
      const sel = rule.selectorText.split(',').map(s => s.trim()).filter(Boolean).map(s => {
        if (/^(html|body|:root)$/i.test(s)) return '.bk';
        if (/^(html|body)\s/i.test(s)) return s.replace(/^(html|body)\s*/i, '.bk ');
        return '.bk ' + s;
      }).join(',');
      out += sel + '{' + decl.join(';') + '}\n';
    }
  } catch (e) { /* foglio non leggibile: si ignora */ }
  st.remove();
  return out;
}

/* ---- apertura del libro ---- */
/* Ripara archivi zip troncati (manca la directory centrale): ricostruisce l'indice dalle intestazioni locali */
function repairZip(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf), n = u.length, ents = [];
  let pos = 0;
  while (pos + 30 <= n && dv.getUint32(pos, true) === 0x04034b50) {
    const flag = dv.getUint16(pos + 6, true), comp = dv.getUint16(pos + 8, true), t = dv.getUint16(pos + 10, true), d = dv.getUint16(pos + 12, true);
    let crc = dv.getUint32(pos + 14, true), cs = dv.getUint32(pos + 18, true), us = dv.getUint32(pos + 22, true);
    const nl = dv.getUint16(pos + 26, true), el = dv.getUint16(pos + 28, true), ds = pos + 30 + nl + el;
    if (ds > n) break;
    let end;
    if ((flag & 8) && cs === 0) {
      let q = ds, found = -1;
      while (q + 16 <= n) { if (dv.getUint32(q, true) === 0x08074b50 && dv.getUint32(q + 8, true) === q - ds) { found = q; break; } q++; }
      if (found < 0) break;
      crc = dv.getUint32(found + 4, true); cs = found - ds; us = dv.getUint32(found + 12, true); end = found + 16;
    } else end = ds + cs;
    if (end > n) break;
    ents.push({ pos, flag, comp, t, d, crc, cs, us, name: u.subarray(pos + 30, pos + 30 + nl) });
    pos = end;
  }
  if (!ents.length) return null;
  const cdSize = ents.reduce((a, e) => a + 46 + e.name.length, 0);
  const out = new Uint8Array(pos + cdSize + 22), o = new DataView(out.buffer);
  out.set(u.subarray(0, pos), 0);
  let p = pos;
  for (const e of ents) {
    o.setUint32(p, 0x02014b50, true); o.setUint16(p + 4, 20, true); o.setUint16(p + 6, 20, true);
    o.setUint16(p + 8, e.flag, true); o.setUint16(p + 10, e.comp, true); o.setUint16(p + 12, e.t, true); o.setUint16(p + 14, e.d, true);
    o.setUint32(p + 16, e.crc, true); o.setUint32(p + 20, e.cs, true); o.setUint32(p + 24, e.us, true);
    o.setUint16(p + 28, e.name.length, true); o.setUint32(p + 42, e.pos, true);
    out.set(e.name, p + 46); p += 46 + e.name.length;
  }
  o.setUint32(p, 0x06054b50, true); o.setUint16(p + 8, ents.length, true); o.setUint16(p + 10, ents.length, true);
  o.setUint32(p + 12, cdSize, true); o.setUint32(p + 16, pos, true);
  return out.buffer;
}
async function openZip(file) {
  if (file && file.arrayBuffer && !(file instanceof ArrayBuffer)) file = await file.arrayBuffer();
  try { return await JSZip.loadAsync(file); }
  catch (e) {
    const fixed = file instanceof ArrayBuffer ? repairZip(file) : null;
    if (!fixed) throw e;
    return JSZip.loadAsync(fixed);
  }
}
async function load(file) {
  const zip = await openZip(file);
  const lower = {};
  zip.forEach(p => { lower[p.toLowerCase()] = p; });
  const entry = p => zip.file(p) || zip.file(lower[String(p).toLowerCase()] || '\u0000');
  const text = async p => { const f = entry(p); if (!f) throw new Error('File mancante nell\u2019EPUB: ' + p); return f.async('string'); };

  const cont = parseXml(await text('META-INF/container.xml'));
  const rf = byLocal(cont, 'rootfile')[0];
  if (!rf) throw new Error('File EPUB non valido (manca container.xml)');
  const opfPath = rf.getAttribute('full-path');
  const opf = parseXml(await text(opfPath));

  const manifest = {};
  byLocal(opf, 'item').forEach(it => {
    const href = it.getAttribute('href'); if (!href) return;
    manifest[it.getAttribute('id')] = { id: it.getAttribute('id'), path: resolve(opfPath, href).path, type: it.getAttribute('media-type') || '', props: it.getAttribute('properties') || '' };
  });
  const spineEl = byLocal(opf, 'spine')[0];
  let spine = byLocal(opf, 'itemref')
    .map(r => ({ ref: r.getAttribute('idref'), linear: r.getAttribute('linear') }))
    .filter(r => manifest[r.ref] && /html|xml/.test(manifest[r.ref].type))
    .map(r => Object.assign({}, manifest[r.ref], { linear: r.linear !== 'no' }));
  const lin = spine.filter(s => s.linear);
  if (lin.length) spine = lin;
  if (!spine.length) throw new Error('Il libro non contiene capitoli leggibili');

  const md = byLocal(opf, 'metadata')[0] || opf;
  const m = n => byLocal(md, n).map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const metaEl = byLocal(md, 'meta');
  const series = (metaEl.find(e => e.getAttribute('name') === 'calibre:series') || { getAttribute: () => '' }).getAttribute('content');
  const meta = {
    title: m('title')[0] || 'Senza titolo',
    authors: m('creator'),
    lang: (m('language')[0] || '').slice(0, 2).toLowerCase(),
    desc: plainFromHtml(m('description')[0] || ''),
    publisher: m('publisher')[0] || '',
    date: (m('date')[0] || '').slice(0, 10),
    series: series || ''
  };

  /* copertina */
  let coverItem = Object.values(manifest).find(i => /cover-image/.test(i.props));
  if (!coverItem) { const mc = metaEl.find(e => e.getAttribute('name') === 'cover'); if (mc) coverItem = manifest[mc.getAttribute('content')]; }
  if (!coverItem) coverItem = Object.values(manifest).find(i => /^image\//.test(i.type) && /cover/i.test(i.id + i.path));

  /* indice */
  let toc = [];
  const navItem = Object.values(manifest).find(i => /\bnav\b/.test(i.props));
  const addToc = (label, base, href, level) => {
    if (!href || !label) return;
    const r = resolve(base, href);
    toc.push({ label, path: r.path, frag: r.frag, level });
  };
  const walkOl = (ol, lvl, base) => {
    if (!ol) return;
    for (const li of Array.from(ol.children)) {
      if (ln(li) !== 'li') continue;
      const a = Array.from(li.children).find(c => ln(c) === 'a' || ln(c) === 'span');
      const label = ((a || li).textContent || '').replace(/\s+/g, ' ').trim();
      if (a && a.getAttribute('href')) addToc(label, base, a.getAttribute('href'), lvl);
      walkOl(Array.from(li.children).find(c => ln(c) === 'ol'), lvl + 1, base);
    }
  };
  try {
    if (navItem && entry(navItem.path)) {
      const nd = parseXhtml(await text(navItem.path));
      const navs = Array.from(nd.getElementsByTagName('nav'));
      const nav = navs.find(n => /\btoc\b/.test(n.getAttribute('epub:type') || '')) || navs[0];
      if (nav) walkOl(Array.from(nav.children).find(c => ln(c) === 'ol'), 0, navItem.path);
    }
    if (!toc.length) {
      const ncx = (spineEl && manifest[spineEl.getAttribute('toc')]) || Object.values(manifest).find(i => /ncx/.test(i.type));
      if (ncx && entry(ncx.path)) {
        const nd = parseXml(await text(ncx.path));
        const walk = (el, lvl) => {
          for (const np of Array.from(el.children)) {
            if (ln(np) !== 'navPoint') continue;
            const t = byLocal(np, 'text')[0], c = byLocal(np, 'content')[0];
            if (t && c) addToc(t.textContent.replace(/\s+/g, ' ').trim(), ncx.path, c.getAttribute('src'), lvl);
            walk(np, lvl + 1);
          }
        };
        const nm = byLocal(nd, 'navMap')[0];
        if (nm) walk(nm, 0);
      }
    }
  } catch (e) { toc = []; }
  const pathIdx = new Map(spine.map((s, i) => [s.path.toLowerCase(), i]));
  toc = toc.map(t => Object.assign(t, { spine: pathIdx.has(t.path.toLowerCase()) ? pathIdx.get(t.path.toLowerCase()) : -1 })).filter(t => t.spine >= 0);

  /* risorse e capitoli */
  const urls = new Map(), cssCache = new Map(), cache = new Map(), texts = new Map();
  async function blobUrl(path) {
    if (urls.has(path)) return urls.get(path);
    const f = entry(path);
    if (!f) { urls.set(path, null); return null; }
    const b = await f.async('blob');
    const mi = Object.values(manifest).find(i => i.path === path);
    const u = URL.createObjectURL(new Blob([b], { type: (mi && mi.type) || guessMime(path) }));
    urls.set(path, u);
    return u;
  }
  const cssEsc = s => (global.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&');

  async function chapter(idx, opts) {
    const light = !!(opts && opts.light);
    if (!light && cache.has(idx)) return cache.get(idx);
    const sp = spine[idx];
    const doc = parseXhtml(await text(sp.path));
    const body = doc.getElementsByTagName('body')[0] || doc.documentElement;
    let css = '';
    if (!light) {
      for (const n of Array.from(doc.querySelectorAll('link[rel~="stylesheet"],style'))) {
        if (ln(n) === 'style') css += scopeCss(n.textContent);
        else {
          const h = n.getAttribute('href'); if (!h) continue;
          const p = resolve(sp.path, h).path;
          if (!cssCache.has(p)) { const f = entry(p); cssCache.set(p, f ? scopeCss(await f.async('string')) : ''); }
          css += cssCache.get(p);
        }
      }
    }
    /* le immagini si riscrivono nel documento sorgente, prima dell'importazione: così il browser non le richiede mai con il percorso relativo */
    if (light) body.querySelectorAll('img,image').forEach(e => e.remove());
    else {
      for (const img of Array.from(body.querySelectorAll('img'))) {
        const s = img.getAttribute('src');
        const u = s && !/^data:/i.test(s) ? await blobUrl(resolve(sp.path, s).path) : s;
        if (!u) { img.remove(); continue; }
        img.setAttribute('src', u);
        ['srcset', 'width', 'height', 'sizes'].forEach(a => img.removeAttribute(a));
      }
      for (const im of Array.from(body.querySelectorAll('image'))) {
        const s = im.getAttribute('xlink:href') || im.getAttribute('href');
        const u = s && (/^data:/i.test(s) ? s : await blobUrl(resolve(sp.path, s).path));
        if (u) { im.setAttribute('href', u); im.setAttributeNS(XLINK, 'xlink:href', u); } else im.remove();
      }
    }
    const root = document.createElement('div');
    for (const c of Array.from(body.childNodes)) root.appendChild(document.importNode(c, true));
    root.querySelectorAll('script,style,link,meta,iframe,object,embed,form,video,audio,base,noscript,template,title').forEach(e => e.remove());
    for (const el of Array.from(root.querySelectorAll('*'))) {
      for (const a of Array.from(el.attributes)) if (/^on/i.test(a.name)) el.removeAttribute(a.name);
      const st = el.getAttribute('style');
      if (st !== null) { const f = filterDecl(st); if (f) el.setAttribute('style', f); else el.removeAttribute('style'); }
      const id = el.getAttribute('id');
      if (id) { el.setAttribute('data-oid', id); if (el.namespaceURI !== 'http://www.w3.org/2000/svg') el.removeAttribute('id'); }
      else if (ln(el) === 'a' && el.getAttribute('name')) el.setAttribute('data-oid', el.getAttribute('name'));
    }
    for (const a of Array.from(root.querySelectorAll('a[href]'))) {
      const h = a.getAttribute('href').trim();
      if (/^(https?:|mailto:|tel:)/i.test(h)) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
      else if (/^[a-z][a-z0-9+.-]*:/i.test(h)) a.removeAttribute('href');
      else {
        const r = resolve(sp.path, h);
        a.setAttribute('data-path', r.path); a.setAttribute('data-frag', r.frag); a.removeAttribute('href');
        if (/noteref/.test((a.getAttribute('epub:type') || '') + ' ' + (a.getAttribute('role') || ''))) a.setAttribute('data-note', '1');
      }
    }
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const parts = [];
    while (tw.nextNode()) parts.push(tw.currentNode.data);
    const txt = parts.join('');
    const ch = { idx, path: sp.path, root, css, text: txt, chars: txt.length, words: (txt.match(/\S+/g) || []).length };
    if (!light) { cache.set(idx, ch); if (cache.size > 4) cache.delete(cache.keys().next().value); }
    return ch;
  }
  function anchorOffset(root, frag) {
    if (!frag) return 0;
    const el = root.querySelector('[data-oid="' + cssEsc(frag) + '"]');
    if (!el) return 0;
    const r = document.createRange();
    r.setStart(root, 0); r.setEndBefore(el);
    return r.toString().length;
  }

  return {
    meta, spine, toc, manifest, anchorOffset, chapter, resolve,
    async plainText(i) { if (!texts.has(i)) texts.set(i, (await chapter(i, { light: true })).text); return texts.get(i); },
    async cover() {
      if (!coverItem) return null;
      const f = entry(coverItem.path); if (!f) return null;
      const b = await f.async('blob');
      return new Blob([b], { type: coverItem.type || guessMime(coverItem.path) });
    },
    dispose() { urls.forEach(u => u && URL.revokeObjectURL(u)); urls.clear(); cache.clear(); }
  };
}

/* ---- libro di esempio generato al volo ---- */
const P = (...t) => t.map(x => '<p>' + x + '</p>').join('\n');
const DEMO = [
  ['Cominciare', P(
    'GoRead è una libreria che vive nel browser. Per aggiungere un libro basta trascinare un file EPUB sulla finestra oppure premere «Aggiungi libri» in alto: il file viene letto, indicizzato e conservato su questo dispositivo, con copertina, indice e informazioni sull’autore. Nulla viene caricato su un server.',
    'Dopo l’importazione il libro compare sullo scaffale. Puoi ordinare i titoli per ultima lettura, titolo, autore o avanzamento, cercare tra i tuoi libri e raggrupparli in raccolte, come «Estate» o «Da regalare». Ogni copertina mostra la percentuale letta, e i libri finiti hanno il loro contrassegno.',
    'Quando un libro non ha una copertina, GoRead ne compone una con titolo e autore. I colori derivano dal titolo, così la stessa opera ha sempre lo stesso aspetto, anche dopo averla rimossa e aggiunta di nuovo.',
    'Questo volume è solo un esempio e puoi eliminarlo quando vuoi, dal menu con i tre puntini sulla copertina. Prima però ti conviene attraversarlo: ogni capitolo racconta una funzione e ti lascia provarla subito, con del testo vero davanti.',
    'Se un file non si apre, il motivo più comune è la protezione dei diritti digitali, il cosiddetto DRM. GoRead legge soltanto EPUB senza protezione: i libri acquistati nei negozi che applicano il DRM vanno prima convertiti nei modi che il negozio stesso consente.')],
  ['Leggere', P(
    'Si gira pagina toccando il bordo destro o sinistro dello schermo, trascinando il dito, usando le frecce della tastiera o la barra spaziatrice. Un tocco al centro mostra o nasconde i comandi. Sugli schermi larghi le pagine si affiancano in una doppia pagina, come in un libro aperto sul tavolo.',
    'In fondo alla pagina c’è una riga di testo che cambia quando la tocchi. La prima voce è il tempo che manca alla fine del capitolo, la stessa idea dei lettori Kindle: ti dice se hai abbastanza minuti per concluderlo prima di scendere dal treno. Le altre voci mostrano il tempo che manca alla fine del libro, il numero di pagina, la posizione e la percentuale.',
    'La stima non è un numero fisso. GoRead misura quanto impieghi a girare le pagine, ignora le pause e i salti nell’indice, e aggiorna la tua velocità mentre leggi. Dopo qualche pagina il tempo indicato si avvicina molto al tuo ritmo reale<a epub:type="noteref" href="#n1" id="r1">1</a>. Se preferisci, puoi impostare la velocità a mano dal menu con i tre puntini.',
    '<figure><img src="img/figura.svg" alt="Una pagina con la riga «Mancano 6 min alla fine del capitolo»"/><figcaption>La riga in fondo alla pagina: toccala per passare da una misura all’altra.</figcaption></figure>',
    'Con i comandi visibili compare anche un cursore: trascinalo per scorrere l’intero libro. Mentre lo sposti vedi il capitolo di destinazione, e puoi sempre tornare con un tocco al punto in cui eri partito, come accade nei lettori più curati.',
    '<aside epub:type="footnote" id="n1"><p>1. Un lettore adulto legge in media circa duecentocinquanta parole al minuto in un testo narrativo. GoRead parte da una stima simile e la corregge in base ai tuoi gesti.</p></aside>')],
  ['Annotare', P(
    'Tieni premuto su una parola e trascina per selezionare un passaggio: compare una barra con quattro colori di evidenziatore, la sottolineatura, la nota e la copia. Un tocco su un’evidenziazione già fatta la riapre, così puoi cambiare colore, aggiungere un pensiero o cancellarla.',
    'Le note restano legate al punto esatto del testo. Quando cambi carattere, dimensione o margini le pagine si ridisegnano, ma l’evidenziazione segue le parole e non la pagina in cui si trovava, quindi non perdi mai il segno.',
    'Il segnalibro si mette con la bandierina in alto, oppure premendo la lettera B sulla tastiera. Compare un nastro nell’angolo della pagina, e ogni segnalibro entra nell’elenco insieme a un frammento del testo, per riconoscerlo a colpo d’occhio.',
    'Dal pannello dei contenuti trovi tre elenchi: l’indice, i segnalibri e le note. Ogni voce ti porta direttamente al punto giusto, e con un solo comando puoi copiare tutte le evidenziazioni e le note del libro, già impaginate come testo, per portarle in un documento o in un messaggio.',
    'Chi studia o prepara una recensione scoprirà presto che l’elenco delle note è la parte più usata: leggere con la matita in mano, ritrovare ogni frase sottolineata e vedere accanto i propri commenti rende il libro un luogo di lavoro, oltre che di piacere.')],
  ['Personalizzare', P(
    'Il pulsante «Aa» apre le impostazioni di lettura. Si sceglie fra cinque temi: bianco, seppia, salvia, ardesia e notte. L’opzione automatica segue il tema del dispositivo, così di sera il libro si scurisce da solo e non abbaglia chi gli sta accanto.',
    'I caratteri sono sei, dai serif pensati per le pagine lunghe a un sans serif molto leggibile. Si regolano la dimensione del testo, l’interlinea e i margini; si può giustificare il testo e attivare la sillabazione, che evita gli spazi troppo larghi nelle righe strette di un telefono.',
    'Chi preferisce scorrere invece di girare pagina può passare alla modalità a scorrimento. Sugli schermi larghi la doppia pagina si può spegnere, e la luminosità del libro si abbassa a parte, con una luce calda che riposa gli occhi la sera.',
    'Molti EPUB portano con sé uno stile dell’editore: corsivi, rientri, titoli centrati. GoRead ne conserva la parte tipografica e scarta colori, caratteri e larghezze che renderebbero illeggibile il testo su uno schermo piccolo. Se non ti piace, lo stile dell’editore si disattiva con un interruttore.')],
  ['Cercare, ascoltare, misurare', P(
    'La ricerca scorre l’intero libro, ignora maiuscole e accenti e mostra ogni risultato con il capitolo e un frammento di contesto. Toccando un risultato il testo trovato resta segnato nella pagina finché non giri pagina.',
    'La lettura ad alta voce usa le voci del tuo dispositivo, scegliendo quella nella lingua del libro. Legge una pagina alla volta e gira pagina da sola: puoi fermarla, riprenderla e cambiare velocità, da molto lenta a una brillante velocità doppia.',
    'La libreria tiene anche il conto di quanto leggi. Un anello mostra i minuti di oggi rispetto all’obiettivo giornaliero, che regoli da cinque minuti a tre ore, e una serie conta i giorni consecutivi in cui l’hai raggiunto. Il tempo conta soltanto mentre il libro è aperto e il dispositivo registra che stai leggendo.',
    'Per ogni libro ricordiamo anche quanto tempo ci hai passato. Nella scheda delle informazioni trovi la percentuale, il tempo stimato per finirlo, le evidenziazioni, i segnalibri e le note raccolte fin qui: un piccolo bilancio della lettura.')],
  ['Limiti e riservatezza', P(
    'Tutto quello che fai resta su questo browser: libri, note, segnalibri e statistiche non partono per nessun server. Ne segue una conseguenza ovvia: non c’è sincronizzazione tra dispositivi, e se cancelli i dati del sito perdi la libreria. Copia le tue note ogni tanto, per precauzione.',
    'Gli EPUB a layout fisso, come i fumetti o i libri illustrati per ragazzi, non sono ancora supportati: si aprono, ma senza la fedeltà che richiedono. I libri con DRM, come detto, non si aprono affatto.',
    'La stima del tempo di lettura è, appunto, una stima: dipende da quanto sei concentrato, da quante pause fai e dal tipo di testo. Un saggio denso si legge più lentamente di un romanzo d’avventura, e GoRead impara la tua velocità proprio per questo. Se cambi genere, la misura si adatta nel giro di poche pagine.',
    'Questo è l’ultimo capitolo. Quando giri l’ultima pagina il libro risulta finito sullo scaffale. Buona lettura.')]
];
const XH = (t, b) => '<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="it" lang="it"><head><meta charset="utf-8"/><title>' + t + '</title></head><body>' + b + '</body></html>';
async function demo() {
  const z = new JSZip();
  z.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  z.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  const items = [], refs = [], navs = [];
  DEMO.forEach(([t, body], i) => {
    const n = i + 1;
    z.file('OEBPS/cap' + n + '.xhtml', XH(t, '<section epub:type="chapter" id="c' + n + '"><h1>' + (n) + '. ' + t + '</h1>\n' + body + '</section>'));
    items.push('<item id="c' + n + '" href="cap' + n + '.xhtml" media-type="application/xhtml+xml"/>');
    refs.push('<itemref idref="c' + n + '"/>');
    navs.push('<li><a href="cap' + n + '.xhtml">' + t + '</a></li>');
  });
  z.file('OEBPS/nav.xhtml', XH('Indice', '<nav epub:type="toc"><h1>Indice</h1><ol>' + navs.join('') + '</ol></nav>'));
  z.file('OEBPS/img/figura.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 260"><rect width="480" height="260" rx="14" fill="#eef3f1"/><rect x="150" y="22" width="180" height="216" rx="8" fill="#fff" stroke="#b7c7c2" stroke-width="2"/><g stroke="#c9d6d2" stroke-width="5" stroke-linecap="round"><path d="M172 56h136M172 76h136M172 96h120M172 116h136M172 136h128M172 156h136"/></g><text x="240" y="204" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="#0b7a75">Mancano 6 min alla fine del capitolo</text></svg>');
  z.file('OEBPS/cover.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2e4b3f"/><stop offset="1" stop-color="#1d3329"/></linearGradient></defs><rect width="600" height="900" fill="url(#g)"/><g fill="none" stroke="#e9dab9" stroke-opacity=".45" stroke-width="2"><path d="M60 650Q300 520 540 650"/><path d="M60 684Q300 554 540 684"/><path d="M60 718Q300 588 540 718"/><path d="M300 520V718"/></g><text x="300" y="290" fill="#efe4cb" font-family="Georgia,serif" font-size="70" text-anchor="middle">Benvenuto</text><text x="300" y="372" fill="#efe4cb" font-family="Georgia,serif" font-size="70" font-style="italic" text-anchor="middle">in GoRead</text><text x="300" y="810" fill="#cdbf9f" font-family="Helvetica,Arial,sans-serif" font-size="24" letter-spacing="5" text-anchor="middle">GUIDA RAPIDA</text></svg>');
  z.file('OEBPS/content.opf', '<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">goread-demo-1</dc:identifier><dc:title>Benvenuto in GoRead</dc:title><dc:creator>Redazione GoRead</dc:creator><dc:language>it</dc:language><dc:publisher>GoRead</dc:publisher><dc:date>2026-12-06</dc:date><dc:description>Una guida rapida, scritta come un piccolo libro, per provare tutte le funzioni del lettore mentre le leggi.</dc:description></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="cover" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/><item id="fig" href="img/figura.svg" media-type="image/svg+xml"/>' + items.join('') + '</manifest><spine>' + refs.join('') + '</spine></package>');
  return z.generateAsync({ type: 'arraybuffer' });
}

global.EPUB = { load, demo, resolve };
})(window);
