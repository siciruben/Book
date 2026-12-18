'use strict';
/* GoRead · fumetti CBR / CBZ: importazione e lettore a pagine intere */
const COMIC = (function () {
  const fail = m => Object.assign(new Error(m), { plain: true });
  const IMG = /\.(jpe?g|png|gif|webp|avif|bmp)$/i;
  const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp' };
  const mimeOf = n => MIME[(n.split('.').pop() || '').toLowerCase()] || 'image/jpeg';
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const okName = n => IMG.test(n) && !/(^|\/)(__MACOSX|\.)/.test(n) && !/(^|\/)\._/.test(n);
  const isComicFile = f => /\.(cbr|cbz)$/i.test(f.name) || /comicbook/i.test(f.type || '');

  /* ---- lettura dell'archivio ---- */
  let unrarP = null;
  function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('decoder RAR non disponibile')); document.head.appendChild(s); }); }
  async function unrar() {
    if (!unrarP) unrarP = (async () => {
      if (!window.UnRar) await loadScript('js/vendor/unrar.min.js');
      const wasm = await (await fetch('js/vendor/unrar.wasm')).arrayBuffer();
      return { wasm };
    })();
    try { return await unrarP; } catch (e) { unrarP = null; throw e; }
  }
  function kind(buf) {
    const u = new Uint8Array(buf, 0, Math.min(8, buf.byteLength));
    if (u[0] === 0x52 && u[1] === 0x61 && u[2] === 0x72 && u[3] === 0x21) return 'rar';
    if (u[0] === 0x50 && u[1] === 0x4b) return 'zip';
    return '';
  }

  /* ---- ZIP letto a pezzi dal file (senza caricarlo tutto in memoria) ---- */
  const U16 = (d, o) => d.getUint16(o, true), U32 = (d, o) => d.getUint32(o, true), U64 = (d, o) => U32(d, o) + U32(d, o + 4) * 4294967296;
  async function zipBlob(blob) {
    if (typeof DecompressionStream === 'undefined') throw fail('nodecomp');
    const size = blob.size, tl = Math.min(size, 65557 + 22);
    const tail = new DataView(await blob.slice(size - tl, size).arrayBuffer());
    let e = -1; for (let i = tl - 22; i >= 0; i--) if (U32(tail, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw fail('il file non sembra un archivio zip valido o è incompleto');
    let count = U16(tail, e + 10), cdSize = U32(tail, e + 12), cdOff = U32(tail, e + 16);
    if (count === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) {
      if (e < 20 || U32(tail, e - 20) !== 0x07064b50) throw fail('archivio zip64 non leggibile');
      const z64 = U64(tail, e - 20 + 8);
      const r = new DataView(await blob.slice(z64, z64 + 56).arrayBuffer());
      if (U32(r, 0) !== 0x06064b50) throw fail('archivio zip64 non leggibile');
      count = U64(r, 32); cdSize = U64(r, 40); cdOff = U64(r, 48);
    }
    const cd = await blob.slice(cdOff, cdOff + cdSize).arrayBuffer(), dv = new DataView(cd), u8 = new Uint8Array(cd), td = new TextDecoder('utf-8');
    const ent = new Map(); let o = 0;
    while (o + 46 <= cd.byteLength && U32(dv, o) === 0x02014b50) {
      const flags = U16(dv, o + 8), method = U16(dv, o + 10); let csz = U32(dv, o + 20), usz = U32(dv, o + 24);
      const nl = U16(dv, o + 28), xl = U16(dv, o + 30), cl = U16(dv, o + 32); let off = U32(dv, o + 42);
      const name = td.decode(u8.subarray(o + 46, o + 46 + nl));
      if (usz === 0xffffffff || csz === 0xffffffff || off === 0xffffffff) {
        let x = o + 46 + nl; const xe = x + xl;
        while (x + 4 <= xe) {
          const id = U16(dv, x), len = U16(dv, x + 2);
          if (id === 1) { let q = x + 4; if (usz === 0xffffffff) { usz = U64(dv, q); q += 8; } if (csz === 0xffffffff) { csz = U64(dv, q); q += 8; } if (off === 0xffffffff) off = U64(dv, q); break; }
          x += 4 + len;
        }
      }
      ent.set(name, { flags, method, csz, usz, off });
      o += 46 + nl + xl + cl;
    }
    const names = [...ent.keys()].filter(n => !n.endsWith('/') && okName(n)).sort(coll.compare);
    const get = async n => {
      const en = ent.get(n); if (!en) return undefined;
      if (en.flags & 1) throw fail('il fumetto è protetto da password');
      const lh = new DataView(await blob.slice(en.off, en.off + 30).arrayBuffer());
      if (U32(lh, 0) !== 0x04034b50) throw fail('archivio danneggiato');
      const st = en.off + 30 + U16(lh, 26) + U16(lh, 28), data = blob.slice(st, st + en.csz);
      if (en.method === 0) return data.arrayBuffer();
      if (en.method !== 8) throw fail('compressione zip non supportata');
      return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    };
    return { names, get };
  }
  /* restituisce { names:[...ordinati], get(name)->Promise<ArrayBuffer>, all(cb) } */
  const RAR_MAX = 700 * 1048576;   /* il decoder RAR tiene tutto il file in memoria */
  async function head(src) { return src instanceof Blob ? src.slice(0, 8).arrayBuffer() : src; }
  async function open(src) {
    const k = kind(await head(src));
    if (k === 'zip') {
      const blob = src instanceof Blob ? src : new Blob([src]);
      try { return await zipBlob(blob); } catch (e) {
        if (!/nodecomp|zip64|zip valido|danneggiato/.test(e.message) || blob.size > 300 * 1048576) throw e;
        /* ripiego per browser vecchi o zip insoliti: JSZip, solo se il file è piccolo */
        const zip = await JSZip.loadAsync(await blob.arrayBuffer());
        const names = []; zip.forEach((p, f) => { if (!f.dir && okName(p)) names.push(p); });
        names.sort(coll.compare);
        return { names, get: n => zip.file(n).async('arraybuffer') };
      }
    }
    if (k === 'rar') {
      if (src.size > RAR_MAX || src.byteLength > RAR_MAX) throw fail('questo CBR pesa più di ' + Math.round(RAR_MAX / 1048576) + ' MB: il decoder RAR lo terrebbe tutto in memoria e il browser si bloccherebbe. Convertilo in CBZ (stesse pagine, formato zip) e aggiungilo di nuovo.');
      const buf = src instanceof Blob ? await src.arrayBuffer() : src;
      const { wasm } = await unrar();
      const ex = await window.UnRar.createExtractorFromData({ wasmBinary: wasm, data: buf });
      const list = ex.getFileList(), solid = !!(list.arcHeader && list.arcHeader.flags.solid);
      const names = [...list.fileHeaders].filter(h => !h.flags.directory && okName(h.name)).map(h => h.name);
      names.sort(coll.compare);
      const copy = u => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
      let q = Promise.resolve();                       /* una sola estrazione alla volta */
      const serial = fn => (q = q.then(fn, fn));
      if (!solid) {
        /* archivio normale: ogni pagina si decomprime da sola, quando serve */
        return { names, get: n => serial(() => { let out; for (const f of ex.extract({ files: [n] }).files) if (f.extraction && !out) out = copy(f.extraction); return out; }) };
      }
      /* archivio «solido»: si decomprime in sequenza, un po' alla volta, tenendo le pagine già passate */
      const set = new Set(names), done = new Map(); let it = null;
      return { names, get: n => serial(async () => {
        if (done.has(n)) return done.get(n).arrayBuffer();
        if (!it) it = ex.extract({ files: h => set.has(h.name) }).files[Symbol.iterator]();
        for (;;) {
          const r = it.next(); if (r.done) break;
          const f = r.value; if (!f.extraction) continue;
          const buf = copy(f.extraction); done.set(f.fileHeader.name, new Blob([buf]));
          if (f.fileHeader.name === n) return buf;
          await sleep(0);
        }
        return done.has(n) ? done.get(n).arrayBuffer() : undefined;
      }) };
    }
    throw fail('il file non è un archivio CBR o CBZ valido.');
  }

  /* ---- importazione ---- */
  async function importOne(file) {
    if (!file.size) throw fail('il file è vuoto. Se è su iCloud, scaricalo prima sul dispositivo.');
    const a = await open(file);   /* il file non viene letto per intero: solo l'indice e la prima pagina */
    if (!a.names.length) throw fail('nel fumetto non ci sono pagine immagine.');
    const first = await a.get(a.names[0]);
    const cover = await shrinkCover(new Blob([first], { type: mimeOf(a.names[0]) }));
    const title = file.name.replace(/\.(cbr|cbz)$/i, '').replace(/[_]+/g, ' ').trim() || 'Fumetto';
    const n = a.names.length;
    const rec = prep({
      id: uid(), kind: 'comic', title, author: 'Fumetto', lang: '', desc: '', publisher: '', date: '', series: '', cover, size: file.size,
      added: Date.now(), opened: 0, spineChars: [n], spineWords: [n * 30], totalChars: n, totalWords: n * 30, cpp: 1,
      toc: [{ label: 'Pagine', spine: 0, level: 0, off: 0 }], pos: { spine: 0, off: 0 }, progress: 0, readSecs: 0, finished: false,
      shelves: [], bookmarks: [], hl: [], pages: n, rtl: false
    });
    if (books.some(b => b.title === rec.title && b.size === rec.size)) return 'dup';
    /* i file grandi si salvano come Blob (restano su disco), quelli piccoli come ArrayBuffer (più compatibile) */
    await DB.putFile(rec.id, file.size > 150 * 1048576 ? file : await file.arrayBuffer()); await DB.put(rec); books.push(rec);
    return rec;
  }

  /* ---- lettore ---- */
  const C = { rec: null, arch: null, names: [], n: 0, cache: new Map(), pend: new Map(), seq: 0, i: 0, z: 1, x: 0, y: 0, chrome: true, tok: 0, fx: null, drag: null };
  let host = null;
  const div = cls => { const d = document.createElement('div'); d.className = cls; return d; };
  const motionOff = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TURNS = [['sfoglia', 'Scheda'], ['curl', 'Curl'], ['scorri', 'Scorri'], ['dissolvi', 'Dissolvi'], ['nessuno', 'Nessuno']];
  const turnKind = () => (motionOff() ? 'nessuno' : (S.turn || 'sfoglia'));
  function build() {
    if (host) return host;
    host = document.createElement('div');
    host.id = 'comic'; host.className = 'view'; host.hidden = true;
    host.innerHTML = `<div class="cm-stage"><img class="cm-img" alt="" draggable="false"></div>
      <div class="bar top cm-top"><button class="ib" data-cm="back" aria-label="Torna alla libreria">${I.back}</button><div class="rtitle" id="cmTitle"></div><button class="ib" data-cm="opts" aria-label="Opzioni di lettura">${ic('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>')}</button></div>
      <div class="bar bottom cm-bot"><div class="track"><input class="sl" id="cmScrub" type="range" min="1" max="1" value="1" step="1" aria-label="Pagina"></div><div class="scrub-lbls"><span id="cmL"></span><span id="cmR"></span></div></div>
      <div class="cm-scrim" hidden></div><div class="cm-pop" hidden></div>
      <div class="cm-load"><div class="spin"></div><div id="cmLoadTxt">Apro il fumetto…</div></div>`;
    $('#app').appendChild(host);
    bind();
    return host;
  }
  const stage = () => $('.cm-stage', host), img = () => $('.cm-img', host);
  function setChromeC(on) { C.chrome = on; host.classList.toggle('chrome-on', on); }
  function apply() {
    const im = img(); im.style.transform = `translate(${C.x}px,${C.y}px) scale(${C.z})`;
    im.classList.add('zm'); clearTimeout(C.zt); C.zt = setTimeout(() => im.classList.remove('zm'), 180);
  }
  function clampPan() {
    const st = stage(), W = st.clientWidth, H = st.clientHeight, im = img();
    const w = im.offsetWidth * C.z, h = im.offsetHeight * C.z;
    const mx = Math.max(0, (w - W) / 2), my = Math.max(0, (h - H) / 2);
    C.x = clamp(C.x, -mx, mx); C.y = clamp(C.y, -my, my);
  }
  async function ensure(i) {
    if (C.cache.has(i)) return C.cache.get(i);
    if (!C.pend.has(i)) {
      const arch = C.arch;
      C.pend.set(i, (async () => {
        const d = await arch.get(C.names[i]); if (!d) throw fail('pagina non leggibile');
        const u = URL.createObjectURL(new Blob([d], { type: mimeOf(C.names[i]) }));
        if (arch !== C.arch) { URL.revokeObjectURL(u); throw fail('chiuso'); }
        C.cache.set(i, u); return u;
      })().finally(() => C.pend.delete(i)));
    }
    return C.pend.get(i);
  }
  const trim = i => { for (const [k, u] of C.cache) if (Math.abs(k - i) > 4) { URL.revokeObjectURL(u); C.cache.delete(k); } };
  /* le pagine vicine si caricano e si decodificano in anticipo: il foglio che si sfoglia non deve mai aspettare */
  function warm(k) {
    if (k < 0 || k >= C.n) return;
    ensure(k).then(u => { const im = new Image(); im.src = u; if (im.decode) im.decode().catch(() => {}); }).catch(() => {});
  }
  /* o.keep: l'immagine della pagina è già al suo posto (la ha messa l'effetto di sfoglio), si aggiorna solo lo stato */
  function show(i, o) {
    o = o || {};
    if (!o.keep) stopFx();
    const rec = C.rec; i = clamp(i, 0, C.n - 1);
    C.i = i; C.z = 1; C.x = 0; C.y = 0; apply();
    const n = C.n, num = i + 1, my = ++C.seq;
    $('#cmScrub', host).value = rtlVal(num); $('#cmL').textContent = rec.rtl ? n + ' pagine' : `Pagina ${num} di ${n}`; $('#cmR').textContent = rec.rtl ? `Pagina ${num} di ${n}` : Math.round(num / n * 100) + '%';
    rec.pos = { spine: 0, off: i }; rec.progress = n > 1 ? i / (n - 1) : 1;
    if (i === n - 1 && !rec.finished) { rec.finished = true; rec.progress = 1; toast('Hai finito «' + rec.title + '»'); }
    queueSave(); R.lastAct = Date.now();
    if (o.keep) { host.classList.remove('cm-wait'); trim(i); [i + 1, i + 2, i - 1].forEach(warm); return; }
    host.classList.toggle('cm-wait', !C.cache.has(i));
    ensure(i).then(u => {
      if (my !== C.seq) return;
      img().src = u; host.classList.remove('cm-wait'); trim(i);
      [i + 1, i + 2, i - 1].forEach(warm);   /* precarica le vicine */
    }).catch(e => { if (my === C.seq && e.message !== 'chiuso') { host.classList.remove('cm-wait'); toast('Non riesco a leggere la pagina ' + num + ': ' + niceErr(e), 4500); } });
  }
  const rtlVal = num => C.rec.rtl ? C.n + 1 - num : num;

  /* ---- effetti di sfogliamento (gli stessi dell'EPUB: Scheda, Curl, Scorri, Dissolvi, Nessuno) ----
     Il foglio che si muove è sempre la pagina di partenza (una copia dello stage); sotto c'è già quella di destinazione.
     «fwd» è fisico: il foglio esce a sinistra (dorso a sinistra). Nei manga (da destra a sinistra) la pagina successiva esce a destra. */
  function stopFx() { if (C.fx) { const f = C.fx; C.fx = null; f(); } }
  function cardBegin(fwd, toUrl, fromUrl, gesture) {
    stopFx();
    const st0 = stage(), W = st0.clientWidth, H = st0.clientHeight;
    const card = div('pcard'), dim = div('pc-dim'), body = div('pc-pg');
    Object.assign(body.style, { left: '0px', top: '0px', width: W + 'px', height: H + 'px', overflow: 'visible' });
    const snap = st0.cloneNode(true);
    snap.classList.add('flow-snap'); snap.removeAttribute('id');
    Object.assign(snap.style, { width: W + 'px', height: H + 'px', transition: 'none' });
    body.appendChild(snap); card.appendChild(body);
    host.classList.add('turning');
    host.append(dim, card);
    img().src = toUrl;                      /* sotto compare già la pagina di destinazione */
    const st = { fwd, from: 0, w: W, card, dim, x: fwd ? 0 : -W, done: false, fromUrl, toUrl };
    if (turnKind() === 'curl' && window.GoCurl && GoCurl.init(st, card, host, { clientY: gesture && gesture.clientY, stride: 0 })) dim.style.display = 'none';
    cardSet(st, st.x);
    return st;
  }
  function cardSet(st, x) {
    if (st.done) return;
    st.x = x;
    if (st.cu) { st.cu.set(Math.min(1, Math.max(0, -x / st.w))); return; }
    const cover = st.fwd ? 1 + x / st.w : -x / st.w;
    const travel = 1 - cover;
    st.card.classList.toggle('rev', !st.fwd);
    st.card.style.transform = `translate3d(${st.fwd ? x : x + st.w}px,0,0)`;
    st.dim.style.opacity = (0.26 * cover).toFixed(3);
    img().style.translate = (0.16 * st.w * cover).toFixed(1) + 'px';
    st.card.style.setProperty('--cr-k', Math.min(1, travel * 7).toFixed(3));
    st.card.style.setProperty('--sh', (0.5 * Math.min(1, cover * 1.6)).toFixed(3));
  }
  function cardEnd(st, commit) {
    if (st.done) return; st.done = true;
    st.card.remove(); st.dim.remove(); if (st.cu) st.cu.end();
    host.classList.remove('turning');
    img().style.translate = '';
    if (!commit && st.fromUrl) img().src = st.fromUrl;   /* annullato: si torna alla pagina di partenza */
  }
  function cardAnimate(st, toX, dur, commit, then) {
    const x0 = st.x, t0 = performance.now();
    const ease = st.io ? (t => t * t * t * (t * (6 * t - 15) + 10)) : (t => 1 - Math.pow(1 - t, 3.2));
    let raf = 0, over = false, wd = 0;
    const finish = () => {
      if (over) return; over = true; cancelAnimationFrame(raf); clearTimeout(wd);
      try { cardEnd(st, commit); } catch (e) { console.error(e); sweep(); }
      if (C.fx === finish) C.fx = null;
      try { if (then) then(); } catch (e) { console.error(e); }
    };
    C.fx = finish;
    wd = setTimeout(finish, dur + 450);   /* se il browser non produce frame il foglio si chiude comunque */
    const lift0 = st.cu ? st.cu.lift : 0;
    const step = now => {
      const t = Math.min(1, (now - t0) / dur), k = ease(t);
      if (st.cu) st.cu.lift = lift0 * (1 - k);
      cardSet(st, x0 + (toX - x0) * k);
      if (t < 1) raf = requestAnimationFrame(step); else finish();
    };
    raf = requestAnimationFrame(step);
  }
  /* rete di sicurezza: toglie fogli rimasti orfani */
  function sweep() {
    $$('.pcard, .pc-dim, .pc-curl, .cm-fade', host).forEach(n => n.remove());
    host.classList.remove('turning'); if (host.querySelector('.cm-img')) img().style.translate = '';
  }
  /* Scorri: la pagina vecchia esce, la nuova entra dal lato opposto */
  function slideFx(fwd, toUrl) {
    stopFx();
    const st0 = stage(), W = st0.clientWidth, snap = st0.cloneNode(true), im = img();
    snap.classList.add('cm-fade'); snap.style.zIndex = 4; snap.style.pointerEvents = 'none';
    host.append(snap); im.src = toUrl;
    const s = fwd ? -W : W, dur = 300, opt = { duration: dur, easing: 'cubic-bezier(.3,.7,.2,1)' };
    const a = snap.animate([{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${s}px,0,0)` }], { ...opt, fill: 'forwards' });
    const b = im.animate([{ transform: `translate3d(${-s}px,0,0)` }, { transform: 'translate3d(0,0,0)' }], opt);
    const end = () => { try { a.cancel(); b.cancel(); } catch (e) { /* ok */ } snap.remove(); };
    C.fx = end; a.onfinish = () => { if (C.fx === end) C.fx = null; end(); };
    setTimeout(() => { if (snap.isConnected) { if (C.fx === end) C.fx = null; end(); } }, dur + 450);
  }
  /* Dissolvi: la copia della pagina vecchia svanisce sopra la nuova */
  function fadeFx(toUrl) {
    stopFx();
    const snap = stage().cloneNode(true);
    snap.classList.add('cm-fade'); snap.style.zIndex = 4; snap.style.pointerEvents = 'none';
    host.append(snap); img().src = toUrl;
    const a = snap.animate({ opacity: [1, 0] }, { duration: 280, easing: 'ease-in-out', fill: 'forwards' });
    const end = () => { try { a.cancel(); } catch (e) { /* ok */ } snap.remove(); };
    C.fx = end; a.onfinish = () => { if (C.fx === end) C.fx = null; end(); };
    setTimeout(() => { if (snap.isConnected) { if (C.fx === end) C.fx = null; end(); } }, 280 + 450);
  }
  /* girare una pagina (tocco, tastiera, scorrimento veloce): con l'effetto scelto se la pagina è già pronta, altrimenti normale */
  function step(d, gesture) {
    const to = C.i + d;
    if (to < 0) return;
    if (to >= C.n) { toast('Ultima pagina'); return; }
    const kind = turnKind(), url = C.cache.get(to), from = C.i;
    if (kind === 'nessuno' || !url || !img().src) { haptic('tap'); show(to); return; }
    stopFx();
    const fromUrl = C.cache.get(from) || img().src;
    const fwd = C.rec.rtl ? d < 0 : d > 0;     /* direzione fisica del foglio */
    haptic('tap');
    if (kind === 'scorri') { slideFx(fwd, url); show(to, { keep: true }); return; }
    if (kind === 'dissolvi') { fadeFx(url); show(to, { keep: true }); return; }
    let st;
    try { st = cardBegin(fwd, url, fromUrl, gesture); } catch (e) { console.error(e); sweep(); img().src = url; show(to, { keep: true }); return; }
    show(to, { keep: true });
    st.io = true; if (st.cu) st.cu.programmatic = true;
    cardAnimate(st, fwd ? -st.w : 0, 420, true);
  }
  const next = () => step(1);
  const prev = () => step(-1);
  const turn = fwd => fwd ? next() : prev();
  function label() {
    const fit = C.rec.fit || 'page';
    img().style.objectFit = 'contain';
    const st = stage(); st.classList.toggle('fitw', fit === 'width');
  }

  /* ---- pannello delle opzioni (le stesse di «Aa» nell'EPUB, per quello che serve a un fumetto) ---- */
  function buildPop() {
    const pop = $('.cm-pop', host), rec = C.rec;
    const seg = (k, cur, opts) => `<div class="seg" data-seg="${k}">${opts.map(([v, n]) => `<button data-v="${v}" aria-pressed="${cur === v}">${n}</button>`).join('')}</div>`;
    pop.innerHTML = `<div class="aa-h"><h2>Lettura</h2></div>
      <div class="aa-sec"><div class="sect">Effetto pagina</div>${seg('turn', S.turn || 'sfoglia', TURNS)}</div>
      <div class="aa-sec"><div class="sect">Direzione</div>${seg('dir', rec.rtl ? 'rtl' : 'ltr', [['ltr', 'Sinistra → destra'], ['rtl', 'Manga ←']])}</div>
      <div class="aa-sec"><div class="sect">Adattamento</div>${seg('fit', rec.fit || 'page', [['page', 'Pagina intera'], ['width', 'Larghezza']])}</div>
      <label class="chk"><input type="checkbox" data-k="tapNav" ${S.tapNav !== false ? 'checked' : ''}><span>Gira pagina toccando i bordi</span></label>
      <label class="chk"><input type="checkbox" data-k="haptic" ${S.haptic !== false ? 'checked' : ''}><span>Feedback tattile</span></label>`;
  }
  function openPop() { stopFx(); buildPop(); $('.cm-pop', host).hidden = false; $('.cm-scrim', host).hidden = false; setChromeC(true); }
  function closePop() { $('.cm-pop', host).hidden = true; $('.cm-scrim', host).hidden = true; }

  function bind() {
    const st = stage();
    host.addEventListener('click', e => {
      const b = e.target.closest('[data-cm]'); if (!b) return;
      const a = b.dataset.cm;
      if (a === 'back') close();
      else if (a === 'opts') openPop();
    });
    $('.cm-scrim', host).addEventListener('click', closePop);
    const pop = $('.cm-pop', host);
    pop.addEventListener('click', e => {
      const b = e.target.closest('.seg button'); if (!b) return;
      const k = b.parentNode.dataset.seg, v = b.dataset.v;
      if (k === 'turn') { S.turn = v; saveS(); }
      else if (k === 'dir') { C.rec.rtl = v === 'rtl'; label(); show(C.i); }
      else if (k === 'fit') { C.rec.fit = v; label(); show(C.i); }
      buildPop();
    });
    pop.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.k; if (k) { S[k] = e.target.checked; saveS(); } });
    $('#cmScrub', host).addEventListener('input', e => { const v = +e.target.value; show((C.rec.rtl ? C.n + 1 - v : v) - 1); });

    /* gesti: tocco ai bordi, trascinamento del foglio (Scheda e Curl), scorrimento, doppio tocco per ingrandire, trascinamento da ingrandito */
    const P = new Map(); let sx = 0, sy = 0, st0 = 0, lastTap = 0, moved = false, pinch0 = 0, z0 = 1, px = 0, py = 0;
    let lastX = 0, lastT = 0, vx = 0, followRaf = 0, followT = 0;
    const FOLLOW_TAU = 90;
    const canDrag = () => (S.turn === 'sfoglia' || S.turn === 'curl' || (!S.turn)) && !motionOff() && C.z === 1 && P.size === 1;
    /* il foglio non salta sotto il dito: parte dal bordo e raggiunge il dito con un avvicinamento morbido */
    const followStep = now => {
      followRaf = 0; const d = C.drag; if (!d) return;
      const dt = Math.min(50, followT ? now - followT : 16); followT = now;
      const tau = d.cu ? FOLLOW_TAU + 130 * Math.exp(-(now - d.t0) / 260) : FOLLOW_TAU;
      const k = 1 - Math.exp(-dt / tau), ex = d.tx - d.x;
      const nx = Math.abs(ex) < 0.25 ? d.tx : d.x + ex * k;
      let more = nx !== d.tx;
      if (d.cu) { const el = d.tl - d.cu.lift; d.cu.lift = Math.abs(el) < 0.25 ? d.tl : d.cu.lift + el * k; if (d.cu.lift !== d.tl) more = true; }
      cardSet(d, nx);
      if (more) followRaf = requestAnimationFrame(followStep); else followT = 0;
    };
    function dragBegin(e, dx) {
      const logical = C.rec.rtl ? dx > 0 : dx < 0, to = C.i + (logical ? 1 : -1);
      if (to < 0 || to >= C.n) return false;
      const url = C.cache.get(to); if (!url) return false;      /* pagina non ancora pronta: resta il gesto di scorrimento normale */
      stopFx(); if (C.chrome) setChromeC(false);
      const fwd = dx < 0, fromUrl = C.cache.get(C.i) || img().src;
      let d;
      try { d = cardBegin(fwd, url, fromUrl, { clientY: sy }); } catch (err) { console.error(err); sweep(); return false; }
      d.to = to; d.logical = logical; d.tx = d.td = d.x; d.tl = 0; d.t0 = performance.now(); d.rdLeft = host.getBoundingClientRect().left; followT = 0;
      C.drag = d; return true;
    }
    function dragMove(e) {
      const d = C.drag, dx = e.clientX - sx, w = d.w, off = dx - Math.sign(dx) * 10;
      d.td = d.fwd ? clamp(Math.min(0, off), -w, 0) : clamp(Math.max(0, off) - w, -w, 0);
      if (d.cu) {
        const hand = clamp(e.clientX - d.rdLeft, 0, w), prog = (d.fwd ? w - hand : hand) / (2 * w);
        d.tx = d.fwd ? -prog * w : -(1 - prog) * w; d.tl = e.clientY - d.cu.startClientY;
      } else d.tx = d.td;
      if (!followRaf) { followT = 0; followRaf = requestAnimationFrame(followStep); }
    }
    function dragEnd(cancel) {
      const d = C.drag; if (!d) return; C.drag = null;
      if (followRaf) { cancelAnimationFrame(followRaf); followRaf = 0; }
      const tx = d.td != null ? d.td : d.x;
      const progress = d.fwd ? -tx / d.w : (tx + d.w) / d.w;
      const v = Date.now() - lastT > 90 ? 0 : vx;
      const flick = d.fwd ? v < -0.35 : v > 0.35, back = d.fwd ? v > 0.35 : v < -0.35;
      const commit = !cancel && !back && (progress > 0.28 || flick);
      const target = commit ? (d.fwd ? -d.w : 0) : (d.fwd ? 0 : -d.w);
      const dur = clamp(Math.abs(target - d.x) / d.w * 380 + 120, 140, 380);
      if (commit) { haptic('tap'); show(d.to, { keep: true }); }
      cardAnimate(d, target, dur, commit);
    }
    st.addEventListener('pointerdown', e => {
      if (C.drag) return;
      st.setPointerCapture(e.pointerId); P.set(e.pointerId, e);
      sx = lastX = e.clientX; sy = e.clientY; st0 = lastT = Date.now(); vx = 0; moved = false; px = C.x; py = C.y;
      if (C.fx) { const f = C.fx; C.fx = null; f(); }   /* un tocco ferma la piega in corso */
      if (P.size === 2) { const [a, b] = [...P.values()]; pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); z0 = C.z; }
    });
    st.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, e);
      if (P.size === 2) { if (C.drag) dragEnd(true); const [a, b] = [...P.values()]; C.z = clamp(z0 * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch0, 1, 5); clampPan(); apply(); moved = true; return; }
      const dx = e.clientX - sx, dy = e.clientY - sy, now = Date.now();
      if (now > lastT) { const inst = (e.clientX - lastX) / (now - lastT); vx = vx === 0 ? inst : 0.45 * vx + 0.55 * inst; }
      lastX = e.clientX; lastT = now;
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
      if (C.drag) { dragMove(e); return; }
      if (C.z > 1) { C.x = px + dx; C.y = py + dy; clampPan(); apply(); return; }
      if (canDrag() && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3 && !C.drag) { if (dragBegin(e, dx)) dragMove(e); }
    });
    const end = e => {
      if (!P.has(e.pointerId)) return; const wasTwo = P.size === 2; P.delete(e.pointerId);
      if (C.drag) { dragEnd(false); return; }
      if (wasTwo) return;
      const dx = e.clientX - sx, dy = e.clientY - sy, W = st.clientWidth;
      if (!moved) {
        const now = Date.now();
        if (now - lastTap < 280) { lastTap = 0; if (C.z > 1) { C.z = 1; C.x = C.y = 0; } else { C.z = 2.5; C.x = (W / 2 - e.clientX) * 1.5; C.y = (st.clientHeight / 2 - e.clientY) * 1.5; clampPan(); } apply(); return; }
        lastTap = now;
        setTimeout(() => {
          if (lastTap !== now) return; lastTap = 0;
          const f = e.clientX / W;
          if (S.tapNav !== false && f < 0.28) turn(!!C.rec.rtl); else if (S.tapNav !== false && f > 0.72) turn(!C.rec.rtl); else setChromeC(!C.chrome);
        }, 290);
      } else if (C.z === 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        turn(C.rec.rtl ? dx > 0 : dx < 0);
      }
    };
    st.addEventListener('pointerup', end);
    st.addEventListener('pointercancel', e => { P.delete(e.pointerId); if (C.drag) dragEnd(true); });
    st.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); C.z = clamp(C.z * (e.deltaY < 0 ? 1.1 : 0.9), 1, 5); clampPan(); apply(); }, { passive: false });
    document.addEventListener('visibilitychange', () => { if (document.hidden && C.rec) { if (C.drag) dragEnd(true); stopFx(); } });
    document.addEventListener('keydown', e => {
      if (!C.rec || host.hidden) return;
      const k = e.key;
      if (k === 'ArrowRight') turn(!C.rec.rtl); else if (k === 'ArrowLeft') turn(!!C.rec.rtl);
      else if (k === ' ' || k === 'PageDown') { e.preventDefault(); next(); } else if (k === 'PageUp') prev();
      else if (k === 'Home') show(0); else if (k === 'End') show(C.n - 1);
      else if (k === 'Escape') { if (!$('.cm-pop', host).hidden) closePop(); else close(); } else return;
      e.preventDefault();
    });
  }
  function cleanup() { C.seq++; C.drag = null; C.cache.forEach(u => URL.revokeObjectURL(u)); C.cache.clear(); C.pend.clear(); C.arch = null; C.names = []; C.n = 0; }
  async function openComic(rec) {
    build(); const tok = ++C.tok;
    const th = resolveTheme(); host.dataset.rt = th;
    $('#library').hidden = true; host.hidden = false; $('.cm-load', host).hidden = false;
    syncStatusBar('notte');
    await nextPaint();
    try {
      const buf = await DB.file(rec.id); if (!buf) throw fail('il file del fumetto non è più disponibile');
      const a = await open(buf);
      if (tok !== C.tok) return;
      if (!a.names.length) throw fail('nel fumetto non ci sono pagine leggibili');
      cleanup(); C.arch = a; C.names = a.names; C.n = a.names.length;
    } catch (e) {
      console.error(e); toast('Impossibile aprire il fumetto: ' + niceErr(e), 5000);
      host.hidden = true; $('#library').hidden = false; syncStatusBar(null); return;
    }
    C.rec = rec; R.rec = rec; rec.opened = Date.now();
    { const k = dayKey(); S.sess[k] = (S.sess[k] || 0) + 1; saveS(); }
    R.lastAct = Date.now(); R.tc = R.tc || 0;
    $('#cmTitle').textContent = rec.title;
    const sc = $('#cmScrub', host); sc.max = C.n;
    label(); setChromeC(true); closePop();
    $('.cm-load', host).hidden = true;
    const start = rec.finished && rec.pos.off >= C.n - 1 ? 0 : clamp((rec.pos && rec.pos.off) || 0, 0, C.n - 1);
    show(start);
    clearInterval(R.tick); R.tick = setInterval(tickStats, 1000);
    setTimeout(() => { if (C.rec === rec) setChromeC(false); }, 2200);
  }
  async function close() {
    clearInterval(R.tick); C.tok++;
    stopFx(); sweep(); closePop();
    host.hidden = true; $('#library').hidden = false; syncStatusBar(null);
    await nextPaint(); await saveNow(); saveSNow();
    cleanup(); img().removeAttribute('src');
    C.rec = null; R.rec = null; renderLibrary();
  }
  return { isComicFile, importOne, openComic, open };
})();
