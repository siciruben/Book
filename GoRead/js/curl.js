/* GoRead · Curl 3D
   Il foglio si arrotola su un cilindro (come in Google Play Libri). La parte ancora piatta resta la copia DOM ritagliata
   lungo la piega (nitidezza perfetta); WebGL disegna solo il rotolo, il retro del foglio con il testo in trasparenza,
   la luce che scorre sul cilindro e le ombre sulla pagina sotto. */
(function () {
  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `precision highp float;
uniform vec2 uRes,uN;uniform float uDpr,uQ,uMax,uR,uCone;uniform vec3 uPaper;uniform sampler2D uTex;
const float PI=3.14159265;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr, n=uN, t=vec2(-n.y,n.x);
  float k=clamp(dot(p,t)/uRes.y,0.,1.);
  float R=uR*(1.+uCone*(k-.5));                       /* raggio che varia lungo la piega: rotolo a cono, come nei progetti 3D */
  float u=dot(p,n)-uQ, L=uMax-uQ, s=-1., sh=1., a=0., fade=smoothstep(0.,uR,L);
  if(u<0.){ float s2=PI*R-u; if(s2<=L){ s=s2; sh=.95-.06*clamp(-u/(2.*R),0.,1.)-.05*exp(u/(.5*R)); a=clamp(L-s2+.5,0.,1.); }
            else a=.26*exp(-(s2-L)/(.8*R+10.))*fade; }
  else if(u<=R){ float q=asin(u/R), s2=PI*R-R*q;
    if(s2<=L){ s=s2; float th=s2/R; sh=.80+.20*sin(th)+.11*exp(-pow((th-2.3)/.26,2.)); a=1.; }
    else { s2=R*q; if(s2<=L){ s=s2; sh=.72+.16*sin(s2/R); a=clamp(L-s2+.5,0.,1.); } } }
  else a=.36*exp(-(u-R)/(1.1*R+14.))*fade*smoothstep(0.,.35*R,u-R+2.);
  vec4 col=vec4(0.,0.,0.,a);
  if(s>=0.){
    vec2 src=t*dot(p,t)+n*(uQ+s);
    if(src.x<0.||src.y<0.||src.x>uRes.x||src.y>uRes.y) discard;
    float ink=texture2D(uTex,src/uRes).a;
    vec3 c=uPaper*sh;
    c*=1.-.035*h(floor(p*uDpr));                      /* grana della carta */
    c=mix(c,c*.80,ink*.10);                           /* solo un accenno del testo sul retro */
    c*=1.-.16*smoothstep(1.6,0.,L-s);                 /* bordo libero del foglio */
    col=vec4(c*a,a);
  }
  gl_FragColor=col;
}`;
  const sh = (gl, t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return gl.getShaderParameter(o, gl.COMPILE_STATUS) ? o : null; };

  /* sagoma del testo della pagina (una barra per riga): serve solo per il «vedo attraverso la carta» sul retro */
  function ink(card, rd, W, H) {
    const k = .5, cv = document.createElement('canvas'); cv.width = Math.ceil(W * k); cv.height = Math.ceil(H * k);
    const g = cv.getContext('2d'), o = rd.getBoundingClientRect(), fl = card.querySelector('.flow-snap'), bd = card.querySelector('.pc-pg').getBoundingClientRect();
    const hit = r => r.right > bd.left && r.left < bd.right && r.bottom > bd.top && r.top < bd.bottom, rg = document.createRange();
    g.fillStyle = '#000';
    if (fl) for (const el of fl.children) {
      const b = el.getBoundingClientRect(); if (b.width && !hit(b)) continue;
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n; (n = tw.nextNode());) {
        if (!n.nodeValue.trim()) continue; rg.selectNodeContents(n);
        for (const r of rg.getClientRects()) if (hit(r)) g.fillRect((r.left - o.left) * k, (r.top - o.top + r.height * .28) * k, r.width * k, r.height * .44 * k);
      }
      el.querySelectorAll('img').forEach(im => { const r = im.getBoundingClientRect(); if (hit(r)) g.fillRect((r.left - o.left) * k, (r.top - o.top) * k, r.width * k, r.height * k); });
    }
    return cv;
  }

  function init(st, card, rd) {
    const W = rd.clientWidth, H = rd.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    const cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:5;pointer-events:none';
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return false;
    const vs = sh(gl, gl.VERTEX_SHADER, VS), fs = sh(gl, gl.FRAGMENT_SHADER, FS); if (!vs || !fs) return false;
    const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, cv.width, cv.height);

    card.style.transform = 'none'; card.style.borderRadius = '0'; card.style.boxShadow = 'none';
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ink(card, rd, W, H));
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));

    const m = (getComputedStyle(card).backgroundColor.match(/[\d.]+/g) || [246, 240, 228]).map(Number);
    const U = n => gl.getUniformLocation(pr, n);
    gl.uniform2f(U('uRes'), W, H); gl.uniform1f(U('uDpr'), dpr); gl.uniform3f(U('uPaper'), m[0] / 255, m[1] / 255, m[2] / 255);

    const R = Math.max(24, Math.min(58, W * .075)), uQ = U('uQ'), uN = U('uN'), uMax = U('uMax'), uCone = U('uCone'), P = [[0, 0], [W, 0], [W, H], [0, H]];
    let ang = .3;
    gl.uniform1f(U('uR'), R);
    card.parentNode.append(cv);
    st.cu = {
      cv, top: rd.getBoundingClientRect().top,
      set(c) {
        /* la piega si inclina verso il punto in cui tieni il dito (o dall'angolo basso nel tocco semplice) */
        const ty = this.ty == null ? H * (.92 - .55 * c) : this.ty, want = Math.max(-.62, Math.min(.62, (ty / H - .5) * 1.5));
        ang += (want - ang) * (this.ty == null ? .35 : .3);
        const N = [Math.cos(ang), Math.sin(ang)], qs = P.map(c2 => c2[0] * N[0] + c2[1] * N[1]);
        const qmax = Math.max(...qs), qmin = Math.min(...qs), qEnd = (qmin + qmax) / 2 - Math.PI * R / 2 - R * 1.4;
        gl.uniform2f(uN, N[0], N[1]); gl.uniform1f(uMax, qmax); gl.uniform1f(uCone, Math.max(-.7, Math.min(.7, ang * 1.8)));
        const q = qmax - c * (qmax - qEnd), poly = [];
        for (let i = 0; i < 4; i++) {         /* taglio del rettangolo lungo la piega: resta la parte ancora piatta */
          const a = P[i], b = P[(i + 1) % 4], da = a[0] * N[0] + a[1] * N[1] - q, db = b[0] * N[0] + b[1] * N[1] - q;
          if (da <= 0) poly.push(a);
          if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); poly.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
        }
        card.style.clipPath = poly.length > 2 ? 'polygon(' + poly.map(p => p[0].toFixed(1) + 'px ' + p[1].toFixed(1) + 'px').join(',') + ')' : 'polygon(0 0,0 0,0 0)';
        gl.uniform1f(uQ, q); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      end() { cv.remove(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    };
    return true;
  }
  window.GoCurl = { init };
})();
