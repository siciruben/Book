/* GoRead · PageCurl (porting WebGL per browser)
   Adattamento per il lettore web ispirato al modello d'interazione di
   oleksandrbalan/pagecurl: piega guidata dal trascinamento, retro del foglio,
   ombra configurata e completamento/cancellazione del gesto.
   La libreria originale è per Jetpack Compose/Kotlin e non viene importata qui.
   Il testo resta DOM (nitido e selezionabile); WebGL disegna solo la geometria
   della piega e le ombre. Il contesto viene creato una volta e preriscaldato. */
(function () {
  const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FS = `precision highp float;
uniform vec2 uRes,uN;uniform float uDpr,uQ,uMax,uR,uCone;uniform vec3 uPaper;
const float PI=3.14159265;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr, n=uN, t=vec2(-n.y,n.x);
  float tp=dot(p,t), k=clamp(tp/uRes.y,0.,1.);
  float R=uR*(1.+uCone*(k-.5));
  float u=dot(p,n)-uQ, L=uMax-uQ, fade=smoothstep(0.,uR,L);
  vec2 f=t*tp+n*uQ;                                    /* punto della piega con la stessa coordinata lungo la piega */
  float on=smoothstep(-4.,14.,min(min(f.x,uRes.x-f.x),min(f.y,uRes.y-f.y)));   /* la piega attraversa davvero il foglio qui? */
  float s=-1.,sh=1.,a=0.,d=0.;
  if(u<0.){ float s2=PI*R-u; vec2 q=t*tp+n*(uQ+s2); d=max(max(-q.x,q.x-uRes.x),max(-q.y,q.y-uRes.y));
    if(d<=.5){ s=s2; sh=.97-.05*clamp(-u/(2.*R),0.,1.)-.05*exp(u/(.5*R)); a=clamp(.5-d,0.,1.); }
    else a=.22*exp(-d/(.8*R+10.))*on*fade; }
  else if(u<=R){ float qq=asin(u/R), s2=PI*R-R*qq; vec2 q=t*tp+n*(uQ+s2); d=max(max(-q.x,q.x-uRes.x),max(-q.y,q.y-uRes.y));
    if(d<=.5){ s=s2; float th=s2/R; sh=.88+.12*sin(th)+.10*exp(-pow((th-2.3)/.26,2.)); a=clamp(.5-d,0.,1.); }
    else { s2=R*qq; q=t*tp+n*(uQ+s2); d=max(max(-q.x,q.x-uRes.x),max(-q.y,q.y-uRes.y));
      if(d<=.5){ s=s2; sh=.80+.14*sin(s2/R); a=clamp(.5-d,0.,1.); } } }
  else a=.27*exp(-(u-R)/(1.1*R+14.))*fade*on*smoothstep(0.,.35*R,u-R+2.);
  vec4 col=vec4(0.,0.,0.,a);
  if(s>=0.){
    vec3 c=uPaper*sh;
    c*=1.-.03*h(floor(p*uDpr));                        /* grana della carta */
    c*=1.-.13*smoothstep(-3.,0.,d);                    /* bordo libero del foglio */
    col=vec4(c*a,a);
  }
  gl_FragColor=col;
}`;
  const shader = (gl, t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return gl.getShaderParameter(o, gl.COMPILE_STATUS) ? o : null; };

  let G = null;
  function make() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 4;
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:5;pointer-events:none';
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const vs = shader(gl, gl.VERTEX_SHADER, VS), fs = shader(gl, gl.FRAGMENT_SHADER, FS); if (!vs || !fs) return null;
    const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['uRes', 'uN', 'uDpr', 'uQ', 'uMax', 'uR', 'uCone', 'uPaper'].forEach(n => U[n] = gl.getUniformLocation(pr, n));
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); G = null; });
    gl.uniform2f(U.uRes, 4, 4); gl.uniform1f(U.uDpr, 1); gl.uniform2f(U.uN, 1, 0); gl.uniform1f(U.uR, 20); gl.uniform1f(U.uMax, 4); gl.uniform1f(U.uQ, 2); gl.uniform1f(U.uCone, 0); gl.uniform3f(U.uPaper, 1, 1, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);              /* disegno a vuoto: costringe il browser a compilare lo shader ora */
    return { cv, gl, U };
  }
  function warm() { if (!G) { try { G = make(); } catch (e) { G = null; } } }
  if (document.readyState === 'complete') setTimeout(warm, 400); else addEventListener('load', () => setTimeout(warm, 600));

  function init(st, card, rd) {
    warm(); if (!G) return false;
    const { cv, gl, U } = G, W = rd.clientWidth, H = rd.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    gl.viewport(0, 0, pw, ph);
    const m = (getComputedStyle(card).backgroundColor.match(/[\d.]+/g) || [246, 240, 228]).map(Number);
    const R = Math.max(28, Math.min(66, W * .085)), P = [[0, 0], [W, 0], [W, H], [0, H]], D = Math.ceil(Math.hypot(W, H));
    gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uDpr, dpr); gl.uniform3f(U.uPaper, m[0] / 255, m[1] / 255, m[2] / 255); gl.uniform1f(U.uR, R);

    /* contenitore ruotato che fa da «forbice» lungo la piega */
    const outer = document.createElement('div'), inner = document.createElement('div');
    outer.style.cssText = `position:absolute;left:0;top:0;width:${2 * D}px;height:${2 * D}px;overflow:hidden;transform-origin:0 0;z-index:4;pointer-events:none;will-change:transform`;
    inner.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;will-change:transform`;
    card.style.transform = 'none'; card.style.borderRadius = '0'; card.style.boxShadow = 'none';
    inner.append(card); outer.append(inner); rd.append(outer, cv);

    let ang = .3;
    st.cu = {
      top: rd.getBoundingClientRect().top,
      set(c) {
        /* la piega si inclina verso il dito (o dall'angolo basso nel tocco semplice) */
        const ty = this.ty == null ? H * (.92 - .5 * c) : this.ty;
        /* La linea di piega si orienta verso il punto di presa, con inerzia
           per evitare tremolii durante il drag su touchscreen. */
        const want = Math.max(-.72, Math.min(.72, (ty / H - .5) * 1.75));
        ang += (want - ang) * .34;
        const N = [Math.cos(ang), Math.sin(ang)], qs = P.map(c2 => c2[0] * N[0] + c2[1] * N[1]);
        const qmax = Math.max(...qs), qmin = Math.min(...qs), qEnd = (qmin + qmax) / 2 - Math.PI * R / 2 - R * 1.4;
        /* La piega accelera all'inizio e rallenta vicino al rilascio, come
           un foglio reale che oppone resistenza prima di distendersi. */
        const progress = c * c * (3 - 2 * c);
        const q = qmax - progress * (qmax - qEnd);
        outer.style.transform = `rotate(${ang}rad) translate(${(q - 2 * D).toFixed(2)}px,${-D}px)`;
        inner.style.transform = `translate(${(2 * D - q).toFixed(2)}px,${D}px) rotate(${-ang}rad)`;
        gl.uniform2f(U.uN, N[0], N[1]); gl.uniform1f(U.uMax, qmax); gl.uniform1f(U.uQ, q);
        gl.uniform1f(U.uCone, Math.max(-.7, Math.min(.7, ang * 1.8)));
        gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      end() { outer.remove(); cv.remove(); }
    };
    return true;
  }
  window.GoCurl = { init, warm };
})();
