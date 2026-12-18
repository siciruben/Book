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
  const C = { rec: null, arch: null, names: [], n: 0, cache: new Map(), pend: new Map(), seq: 0, i: 0, z: 1, x: 0, y: 0, chrome: true, tok: 0 };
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
  function show(i) {
    const rec = C.rec; i = clamp(i, 0, C.n - 1);
    C.i = i; C.z = 1; C.x = 0; C.y = 0; apply();
    const n = C.n, num = i + 1, my = ++C.seq;
    $('#cmScrub', host).value = rtlVal(num); $('#cmL').textContent = rec.rtl ? n + ' pagine' : `Pagina ${num} di ${n}`; $('#cmR').textContent = rec.rtl ? `Pagina ${num} di ${n}` : Math.round(num / n * 100) + '%';
    rec.pos = { spine: 0, off: i }; rec.progress = n > 1 ? i / (n - 1) : 1;
    if (i === n - 1 && !rec.finished) { rec.finished = true; rec.progress = 1; toast('Hai finito «' + rec.title + '»'); }
    queueSave(); R.lastAct = Date.now();
    host.classList.toggle('cm-wait', !C.cache.has(i));
    ensure(i).then(u => {
      if (my !== C.seq) return;
      img().src = u; host.classList.remove('cm-wait'); trim(i);
      [i + 1, i + 2, i - 1].forEach(k => { if (k >= 0 && k < n) ensure(k).catch(() => {}); });   /* precarica le vicine */
    }).catch(e => { if (my === C.seq && e.message !== 'chiuso') { host.classList.remove('cm-wait'); toast('Non riesco a leggere la pagina ' + num + ': ' + niceErr(e), 4500); } });
  }
  const rtlVal = num => C.rec.rtl ? C.n + 1 - num : num;
  const next = () => { if (C.i < C.n - 1) show(C.i + 1); else toast('Ultima pagina'); };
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
    $('#cmScrub', host).addEventListener('input', e => { const v = +e.target.value; show((C.rec.rtl ? C.n + 1 - v : v) - 1); });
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
      else if (k === 'Home') show(0); else if (k === 'End') show(C.n - 1);
      else if (k === 'Escape') close(); else return;
      e.preventDefault();
    });
  }
  function cleanup() { C.seq++; C.cache.forEach(u => URL.revokeObjectURL(u)); C.cache.clear(); C.pend.clear(); C.arch = null; C.names = []; C.n = 0; }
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
    label(); setChromeC(true);
    $('.cm-load', host).hidden = true;
    const start = rec.finished && rec.pos.off >= C.n - 1 ? 0 : clamp((rec.pos && rec.pos.off) || 0, 0, C.n - 1);
    show(start);
    clearInterval(R.tick); R.tick = setInterval(tickStats, 1000);
    setTimeout(() => { if (C.rec === rec) setChromeC(false); }, 2200);
  }
  async function close() {
    clearInterval(R.tick); C.tok++;
    host.hidden = true; $('#library').hidden = false; syncStatusBar(null);
    await nextPaint(); await saveNow(); saveSNow();
    cleanup(); img().removeAttribute('src');
    C.rec = null; R.rec = null; renderLibrary();
  }
  return { isComicFile, importOne, openComic, open };
})();
