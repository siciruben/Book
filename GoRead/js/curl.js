/* GoRead · PageCurl geometry engine
 *
 * The drag model and fold geometry are adapted from the MIT-licensed
 * Grabfold project by JavocSoft (https://github.com/javocsoft/grabfold).
 * GoRead keeps its own EPUB pagination and DOM page snapshots; this module
 * supplies the corner-following fold without converting live text to canvas.
 *
 * Core idea: the crease is the perpendicular bisector between the point at
 * which the free edge was grabbed and the point to which the hand has moved.
 * This makes the fold originate at the real grab height and tilt with the
 * finger, rather than rotating the whole page around a fixed axis.
 */
(function () {
  'use strict';

  const SHADOW_SPAN = 0.42;
  const ROLL_SHARE = 0.75;
  const LEAST_MOVE = 0.5;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function clipHalfPlane(poly, side) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const sa = side(a), sb = side(b);
      if (sa >= 0) out.push(a);
      if ((sa >= 0) !== (sb >= 0)) {
        const t = sa / (sa - sb);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  }

  function reflect(p, through, normal) {
    const square = normal.x * normal.x + normal.y * normal.y || 1;
    const over = ((p.x - through.x) * normal.x + (p.y - through.y) * normal.y) / square;
    return { x: p.x - 2 * over * normal.x, y: p.y - 2 * over * normal.y };
  }

  function strip(through, normal, span, length) {
    const size = Math.hypot(normal.x, normal.y) || 1;
    const acrossX = -normal.x / size, acrossY = -normal.y / size;
    const alongX = -acrossY, alongY = acrossX;
    return {
      x: through.x - alongX * length / 2,
      y: through.y - alongY * length / 2,
      angle: Math.atan2(acrossY, acrossX), span, length
    };
  }

  function foldGeometry(input) {
    const { spine, width, height } = input;
    const progress = clamp(input.progress, 0, 1);
    const carried = Math.max(LEAST_MOVE, width * 2 * progress);
    const grab = { x: spine === 'left' ? width : 0, y: input.grabY };
    const reached = spine === 'left' ? width - carried : carried;
    const spineX = spine === 'left' ? 0 : width;
    // Keep the hand point faithful to the pointer's vertical travel. The old
    // lean limiter increasingly suppressed diagonal drags near the corner,
    // making the crease appear detached from the finger.
    // HINGE: the sheet is bound to the spine like a book page. The crease may
    // tilt with the finger, but it can never cross the spine edge: both spine
    // corners must stay on the leaf side. For a spine corner S the signed side
    // of the crease is  A + B*lift - lift^2/2  (A > 0, B = S.y - grabY), which
    // is >= 0 on an interval around lift = 0, so the allowed lift is analytic.
    const gap = Math.abs(reached - grab.x);
    const midX = (grab.x + reached) / 2;
    const A = Math.abs(spineX - midX) * gap;
    let lo = -Infinity, hi = Infinity;
    for (const sy of [0, height]) {
      const B = sy - input.grabY, root = Math.sqrt(B * B + 2 * A);
      lo = Math.max(lo, B - root);
      hi = Math.min(hi, B + root);
    }
    const lift = clamp(input.lift, lo, hi);
    const point = { x: reached, y: input.grabY + lift };
    const normal = { x: point.x - grab.x, y: point.y - grab.y };
    const middle = { x: (grab.x + point.x) / 2, y: (grab.y + point.y) / 2 };
    const page = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
    const side = p => (p.x - middle.x) * normal.x + (p.y - middle.y) * normal.y;
    const leaf = clipHalfPlane(page, side);
    const uncovered = clipHalfPlane(page, p => -side(p));
    // The turned-over part is the mirror image of the part it covers: the
    // reverse face is the same sheet seen from behind, so its content is
    // reflected across the crease (a single reflection, no extra rotation).
    const nl = Math.hypot(normal.x, normal.y) || 1;
    const ux = normal.x / nl, uy = normal.y / nl;
    const md = middle.x * ux + middle.y * uy;
    const matrix = [1 - 2 * ux * ux, -2 * ux * uy, -2 * ux * uy, 1 - 2 * uy * uy, 2 * md * ux, 2 * md * uy];
    // Where the folded flap really lies on the sheet (reflection of the
    // uncovered part across the crease), bounded by the sheet itself so it
    // can never poke out past the spine or the reader edges.
    let flapSheet = uncovered.map(p => reflect(p, middle, normal));
    flapSheet = clipHalfPlane(flapSheet, p => p.x);
    flapSheet = clipHalfPlane(flapSheet, p => width - p.x);
    flapSheet = clipHalfPlane(flapSheet, p => p.y);
    flapSheet = clipHalfPlane(flapSheet, p => height - p.y);
    const depth = Math.sin(Math.PI * progress);
    const span = SHADOW_SPAN * width * depth;
    const reach = 2 * Math.hypot(width, height);
    return {
      leaf, uncovered, flap: uncovered, flapSheet, matrix, lift,
      roll: strip(middle, normal, span * ROLL_SHARE, reach),
      cast: strip(middle, normal, span, reach),
      depth
    };
  }

  function polygon(points) {
    if (!points || points.length < 3) return 'polygon(0 0, 0 0, 0 0)';
    return `polygon(${points.map(p => `${p.x.toFixed(2)}px ${p.y.toFixed(2)}px`).join(', ')})`;
  }

  function makeBand(doc, className) {
    const el = doc.createElement('div');
    el.className = className;
    Object.assign(el.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', transformOrigin: '0 0' });
    return el;
  }

  function placeBand(el, band, gradient) {
    el.style.width = `${Math.max(0, band.span).toFixed(2)}px`;
    el.style.height = `${band.length.toFixed(2)}px`;
    el.style.transform = `translate(${band.x.toFixed(2)}px, ${band.y.toFixed(2)}px) rotate(${band.angle.toFixed(4)}rad)`;
    el.style.backgroundImage = gradient;
  }

  function init(st, card, rd, options) {
    const body = card.querySelector('.pc-pg');
    const flow = body && body.querySelector('.flow-snap');
    if (!body || !flow) return false;

    const paper = getComputedStyle(card).backgroundColor || 'transparent';
    card.style.background = 'transparent';
    card.style.boxShadow = 'none';
    card.style.borderRadius = '0';
    body.style.backgroundColor = paper;
    const rect = body.getBoundingClientRect();
    const width = Math.max(1, rect.width), height = Math.max(1, rect.height);
    const pageLeft = rect.left - rd.getBoundingClientRect().left;
    const pageTop = rect.top - rd.getBoundingClientRect().top;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const clientY = options && Number.isFinite(options.clientY) ? options.clientY : rect.top + height / 2;
    const grabY = clamp(clientY - rect.top, 0, height);
    // The reverse face belongs to the sheet being turned, not to the
    // destination page underneath. Otherwise the destination text appears
    // on the moving flap as soon as the gesture starts (page inversion).
    const backPage = st.from;
    const stride = options && Number.isFinite(options.stride) ? options.stride : width;

    // The existing page remains the resting face. The reverse face is a
    // snapshot of that same sheet; the live reader underneath shows the
    // destination page. Keeping these separate avoids swapping page content.
    // flapClip is NOT transformed: it clips the rotated flap in sheet
    // coordinates, so the flap stays inside the hinged sheet.
    const flapClip = document.createElement('div');
    flapClip.className = 'pc-curl';
    Object.assign(flapClip.style, {
      position: 'absolute', left: `${pageLeft}px`, top: `${pageTop}px`,
      width: `${width}px`, height: `${height}px`, zIndex: '6',
      pointerEvents: 'none', overflow: 'hidden'
    });
    const flapRoot = document.createElement('div');
    Object.assign(flapRoot.style, {
      position: 'absolute', left: '0px', top: '0px',
      width: `${width}px`, height: `${height}px`,
      pointerEvents: 'none', overflow: 'hidden', transformOrigin: '0 0',
      willChange: 'transform'
    });
    flapClip.append(flapRoot);
    const reverse = body.cloneNode(true);
    Object.assign(reverse.style, {
      left: '0px', top: '0px', width: `${width}px`, height: `${height}px`,
      clipPath: 'none', overflow: 'hidden', position: 'absolute', margin: '0',
      transform: 'none', opacity: '1', backgroundColor: paper
    });
    // Back of the paper: the printed page shows through faintly, on slightly
    // lighter stock.
    const rgb = (paper.match(/[\d.]+/g) || [248, 241, 227]).slice(0, 3).map(Number);
    const dark = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) < 120;
    reverse.style.backgroundColor = `rgb(${rgb.map(v => Math.round(dark ? v + (255 - v) * 0.1 : v + (255 - v) * 0.55)).join(',')})`;
    const face = document.createElement('div');
    Object.assign(face.style, { position: 'absolute', left: '0', top: '0', width: `${width}px`, height: `${height}px`, opacity: dark ? '0.22' : '0.3', pointerEvents: 'none' });
    while (reverse.firstChild) face.appendChild(reverse.firstChild);
    reverse.appendChild(face);
    const reverseFlow = reverse.querySelector('.flow-snap');
    if (reverseFlow) {
      reverseFlow.style.transition = 'none';
      reverseFlow.style.transform = `translate3d(${-backPage * stride}px,0,0)`;
    }
    flapRoot.append(reverse);

    const castRoot = document.createElement('div');
    castRoot.className = 'pc-curl';
    Object.assign(castRoot.style, {
      position: 'absolute', left: `${pageLeft}px`, top: `${pageTop}px`,
      width: `${width}px`, height: `${height}px`, zIndex: '5',
      pointerEvents: 'none', overflow: 'hidden'
    });
    const castBand = makeBand(document, 'pc-curl-cast');
    castRoot.append(castBand);

    const rollBand = makeBand(document, 'pc-curl-roll');
    reverse.append(rollBand);
    rd.append(castRoot, flapClip);

    // The source face is clipped to the un-folded half. The reverse face is
    // transformed and clipped independently, just as a physical sheet is.
    body.style.willChange = 'clip-path';
    body.style.overflow = 'hidden';

    const api = {
      startClientY: clientY,
      grabY,
      lift: 0,
      set(c) {
        const progressAlongTrack = st.fwd ? c : 1 - c;
        const progress = clamp(progressAlongTrack, 0, 1);
        const fold = foldGeometry({
          spine: st.fwd ? 'left' : 'right', width, height,
          progress, grabY: this.grabY, lift: this.lift
        });
        // Keep the stored lift inside the range the hinge allows: otherwise an
        // out-of-range finger position piles up invisibly and, when the finger
        // comes back, the page seems stuck until the raw value re-enters the range.
        this.lift = fold.lift;
        const dark = 0.36 * fold.depth;
        body.style.clipPath = polygon(fold.leaf);
        castRoot.style.clipPath = polygon(fold.uncovered);
        placeBand(castBand, fold.cast,
          `linear-gradient(to right, rgba(0,0,0,${dark.toFixed(3)}), rgba(0,0,0,0))`);
        flapClip.style.clipPath = polygon(fold.flapSheet);
        flapRoot.style.transform = `matrix(${fold.matrix.map(v => v.toFixed(5)).join(',')})`;
        reverse.style.clipPath = polygon(fold.flap);
        placeBand(rollBand, fold.roll,
          `linear-gradient(to right, rgba(0,0,0,${dark.toFixed(3)}) 0%, rgba(0,0,0,${(dark * .62).toFixed(3)}) 7%, rgba(255,255,255,${(.2 * fold.depth).toFixed(3)}) 18%, rgba(0,0,0,${(dark * .4).toFixed(3)}) 40%, rgba(0,0,0,0) 100%)`);
      },
      end() {
        body.style.clipPath = '';
        body.style.willChange = '';
        body.style.overflow = '';
        castRoot.remove();
        flapClip.remove();
      }
    };
    st.cu = api;
    api.set(st.fwd ? 0 : 1);
    return true;
  }

  function warm() { /* DOM fold: no GPU context to initialise. */ }
  window.GoCurl = { init, warm, _fold: foldGeometry };
})();
