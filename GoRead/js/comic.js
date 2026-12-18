'use strict';
/* GoRead · fumetti CBR / CBZ: importazione e lettore a pagine intere */
const COMIC = (function () {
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
  /* restituisce { names:[...ordinati], get(name)->Promise<ArrayBuffer>, all(cb) } */
  async function open(buf) {
    const k = kind(buf);
    if (k === 'zip') {
      const zip = await JSZip.loadAsync(buf);
      const names = []; zip.forEach((p, f) => { if (!f.dir && okName(p)) names.push(p); });
      names.sort(coll.compare);
      return { names, get: n => zip.file(n).async('arraybuffer') };
    }
    if (k === 'rar') {
      const { wasm } = await unrar();
      const ex = await window.UnRar.createExtractorFromData({ wasmBinary: wasm, data: buf });
      const names = [...ex.getFileList().fileHeaders].filter(h => !h.flags.directory && okName(h.name)).map(h => h.name);
      names.sort(coll.compare);
      /* l'estrazione RAR è sequenziale: si decomprimono tutte le pagine una volta sola */
      let cache = null;
      const all = () => cache || (cache = (() => {
        const m = new Map(), set = new Set(names);
        const r = ex.extract({ files: h => set.has(h.name) });
        for (const f of r.files) if (f.extraction) m.set(f.fileHeader.name, f.extraction.buffer.slice(f.extraction.byteOffset, f.extraction.byteOffset + f.extraction.byteLength));
        return m;
      })());
      return { names, get: async n => all().get(n) };
    }
    throw new Error('il file non è un archivio CBR o CBZ valido.');
  }

  /* ---- importazione ---- */
  async function importOne(file) {
    const buf = await file.arrayBuffer();
    if (!buf.byteLength) throw new Error('il file è vuoto. Se è su iCloud, scaricalo prima sul dispositivo.');
    const a = await open(buf);
    if (!a.names.length) throw new Error('nel fumetto non ci sono pagine immagine.');
    const first = await a.get(a.names[0]);
    const cover = await shrinkCover(new Blob([first], { type: mimeOf(a.names[0]) }));
    const title = file.name.replace(/\.(cbr|cbz)$/i, '').replace(/[_]+/g, ' ').trim() || 'Fumetto';
    const n = a.names.length;
    const rec = prep({
      id: uid(), kind: 'comic', title, author: 'Fumetto', lang: '', desc: '', publisher: '', date: '', series: '', cover, size: buf.byteLength,
      added: Date.now(), opened: 0, spineChars: [n], spineWords: [n * 30], totalChars: n, totalWords: n * 30, cpp: 1,
      toc: [{ label: 'Pagine', spine: 0, level: 0, off: 0 }], pos: { spine: 0, off: 0 }, progress: 0, readSecs: 0, finished: false,
      shelves: [], bookmarks: [], hl: [], pages: n, rtl: false
    });
    if (books.some(b => b.title === rec.title && b.size === rec.size)) return 'dup';
    await DB.putFile(rec.id, buf); await DB.put(rec); books.push(rec);
    return rec;
  }

  /* ---- lettore ---- */
  const C = { rec: null, urls: [], i: 0, z: 1, x: 0, y: 0, chrome: true, tok: 0 };
  let host = null;
  function build() {
    if (host) return host;
    host = document.createElement('div');
    host.id = 'comic'; host.className = 'view'; host.hidden = true;
    host.innerHTML = `<div class="cm-stage"><img class="cm-img" alt="" draggable="false"></div>
      <div class="bar top cm-top"><button class="ib" data-cm="back" aria-label="Torna alla libreria">${I.back}</button><div class="rtitle" id="cmTitle"></div><button class="chip sm" data-cm="dir" aria-label="Direzione di lettura"></button><button class="chip sm" data-cm="fit" aria-label="Adattamento"></button></div>
      <div class="bar bottom cm-bot"><div class="track"><input class="sl" id="cmScrub" type="range" min="1" max="1" value="1" step="1" aria-label="Pagina"></div><div class="scrub-lbls"><span id="cmL"></span><span id="cmR"></span></div></div>
      <div class="cm-load"><div class="spin"></div><div id="cmLoadTxt">Apro il fumetto…</div></div>`;
    $('#app').appendChild(host);
    bind();
    return host;
  }
  const stage = () => $('.cm-stage', host), img = () => $('.cm-img', host);
  function setChromeC(on) { C.chrome = on; host.classList.toggle('chrome-on', on); }
  function apply() {
    const im = img(); im.style.transform = `translate(${C.x}px,${C.y}px) scale(${C.z})`;
  }
  function clampPan() {
    const st = stage(), W = st.clientWidth, H = st.clientHeight, im = img();
    const w = im.offsetWidth * C.z, h = im.offsetHeight * C.z;
    const mx = Math.max(0, (w - W) / 2), my = Math.max(0, (h - H) / 2);
    C.x = clamp(C.x, -mx, mx); C.y = clamp(C.y, -my, my);
  }
  function show(i, dir) {
    const rec = C.rec; i = clamp(i, 0, C.urls.length - 1);
    C.i = i; C.z = 1; C.x = 0; C.y = 0;
    const im = img(); im.src = C.urls[i]; apply();
    const n = C.urls.length, num = i + 1;
    $('#cmScrub', host).value = rtlVal(num); $('#cmL').textContent = rec.rtl ? n + ' pagine' : `Pagina ${num} di ${n}`; $('#cmR').textContent = rec.rtl ? `Pagina ${num} di ${n}` : Math.round(num / n * 100) + '%';
    rec.pos = { spine: 0, off: i }; rec.progress = n > 1 ? i / (n - 1) : 1;
    if (i === n - 1 && !rec.finished) { rec.finished = true; rec.progress = 1; toast('Hai finito «' + rec.title + '»'); }
    queueSave(); R.lastAct = Date.now();
    /* precarica la pagina successiva */
    [i + 1, i - 1].forEach(k => { if (C.urls[k]) { const p = new Image(); p.src = C.urls[k]; } });
  }
  const rtlVal = num => C.rec.rtl ? C.urls.length + 1 - num : num;
  const next = () => { if (C.i < C.urls.length - 1) show(C.i + 1); else toast('Ultima pagina'); };
  const prev = () => { if (C.i > 0) show(C.i - 1); };
  const turn = fwd => fwd ? next() : prev();
  function label() {
    $('[data-cm="dir"]', host).textContent = C.rec.rtl ? 'Manga ←' : 'Sinistra → destra';
    const fit = C.rec.fit || 'page';
    $('[data-cm="fit"]', host).textContent = fit === 'width' ? 'Larghezza' : 'Pagina intera';
    img().style.objectFit = 'contain';
    const st = stage(); st.classList.toggle('fitw', fit === 'width');
  }
  function bind() {
    const st = stage();
    host.addEventListener('click', e => {
      const b = e.target.closest('[data-cm]'); if (!b) return;
      const a = b.dataset.cm;
      if (a === 'back') close();
      else if (a === 'dir') { C.rec.rtl = !C.rec.rtl; label(); show(C.i); }
      else if (a === 'fit') { C.rec.fit = (C.rec.fit || 'page') === 'page' ? 'width' : 'page'; label(); show(C.i); }
    });
    $('#cmScrub', host).addEventListener('input', e => { const v = +e.target.value; show((C.rec.rtl ? C.urls.length + 1 - v : v) - 1); });
    /* gesti: tocco ai bordi, scorrimento, doppio tocco per ingrandire, trascinamento da ingrandito */
    const P = new Map(); let sx = 0, sy = 0, st0 = 0, lastTap = 0, moved = false, pinch0 = 0, z0 = 1, px = 0, py = 0;
    st.addEventListener('pointerdown', e => {
      st.setPointerCapture(e.pointerId); P.set(e.pointerId, e);
      sx = e.clientX; sy = e.clientY; st0 = Date.now(); moved = false; px = C.x; py = C.y;
      if (P.size === 2) { const [a, b] = [...P.values()]; pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); z0 = C.z; }
    });
    st.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, e);
      if (P.size === 2) { const [a, b] = [...P.values()]; C.z = clamp(z0 * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch0, 1, 5); clampPan(); apply(); moved = true; return; }
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
      if (C.z > 1) { C.x = px + dx; C.y = py + dy; clampPan(); apply(); }
    });
    const end = e => {
      if (!P.has(e.pointerId)) return; const wasTwo = P.size === 2; P.delete(e.pointerId);
      if (wasTwo) return;
      const dx = e.clientX - sx, dy = e.clientY - sy, W = st.clientWidth;
      if (!moved) {
        const now = Date.now();
        if (now - lastTap < 280) { lastTap = 0; if (C.z > 1) { C.z = 1; C.x = C.y = 0; } else { C.z = 2.5; C.x = (W / 2 - e.clientX) * 1.5; C.y = (st.clientHeight / 2 - e.clientY) * 1.5; clampPan(); } apply(); return; }
        lastTap = now;
        setTimeout(() => {
          if (lastTap !== now) return; lastTap = 0;
          const f = e.clientX / W;
          if (f < 0.28) turn(!!C.rec.rtl); else if (f > 0.72) turn(!C.rec.rtl); else setChromeC(!C.chrome);
        }, 290);
      } else if (C.z === 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        turn(C.rec.rtl ? dx > 0 : dx < 0);
      }
    };
    st.addEventListener('pointerup', end); st.addEventListener('pointercancel', e => P.delete(e.pointerId));
    st.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); C.z = clamp(C.z * (e.deltaY < 0 ? 1.1 : 0.9), 1, 5); clampPan(); apply(); }, { passive: false });
    document.addEventListener('keydown', e => {
      if (!C.rec || host.hidden) return;
      const k = e.key;
      if (k === 'ArrowRight') turn(!C.rec.rtl); else if (k === 'ArrowLeft') turn(!!C.rec.rtl);
      else if (k === ' ' || k === 'PageDown') { e.preventDefault(); next(); } else if (k === 'PageUp') prev();
      else if (k === 'Home') show(0); else if (k === 'End') show(C.urls.length - 1);
      else if (k === 'Escape') close(); else return;
      e.preventDefault();
    });
  }
  async function openComic(rec) {
    build(); const tok = ++C.tok;
    const th = resolveTheme(); host.dataset.rt = th;
    $('#library').hidden = true; host.hidden = false; $('.cm-load', host).hidden = false;
    syncStatusBar('notte');
    await nextPaint();
    try {
      const buf = await DB.file(rec.id); if (!buf) throw new Error('il file del fumetto non è più disponibile');
      const a = await open(buf);
      C.urls.forEach(u => URL.revokeObjectURL(u)); C.urls = [];
      for (let k = 0; k < a.names.length; k++) {
        if (tok !== C.tok) return;
        const d = await a.get(a.names[k]);
        if (d) C.urls.push(URL.createObjectURL(new Blob([d], { type: mimeOf(a.names[k]) })));
        if (k === 0 || k % 12 === 11) { $('#cmLoadTxt', host).textContent = `Preparo le pagine… ${k + 1} di ${a.names.length}`; await sleep(0); }
      }
      if (!C.urls.length) throw new Error('nel fumetto non ci sono pagine leggibili');
    } catch (e) {
      console.error(e); toast('Impossibile aprire il fumetto: ' + niceErr(e), 5000);
      host.hidden = true; $('#library').hidden = false; syncStatusBar(null); return;
    }
    C.rec = rec; R.rec = rec; rec.opened = Date.now();
    { const k = dayKey(); S.sess[k] = (S.sess[k] || 0) + 1; saveS(); }
    R.lastAct = Date.now(); R.tc = R.tc || 0;
    $('#cmTitle').textContent = rec.title;
    const sc = $('#cmScrub', host); sc.max = C.urls.length; 
    label(); setChromeC(true);
    $('.cm-load', host).hidden = true;
    const start = rec.finished && rec.pos.off >= C.urls.length - 1 ? 0 : (rec.pos && rec.pos.off) || 0;
    show(start);
    clearInterval(R.tick); R.tick = setInterval(tickStats, 1000);
    setTimeout(() => { if (C.rec === rec) setChromeC(false); }, 2200);
  }
  async function close() {
    clearInterval(R.tick); C.tok++;
    host.hidden = true; $('#library').hidden = false; syncStatusBar(null);
    await nextPaint(); await saveNow(); saveSNow();
    C.urls.forEach(u => URL.revokeObjectURL(u)); C.urls = []; img().removeAttribute('src');
    C.rec = null; R.rec = null; renderLibrary();
  }
  return { isComicFile, importOne, openComic };
})();
