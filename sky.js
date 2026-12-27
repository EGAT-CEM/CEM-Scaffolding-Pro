/* Sky behind the 3D model: day, night, and one half turn of the sky between them when the theme changes.
   The sun and the moon rise in the east, climb high over the south and set in the west. The one light of the scene stands
   exactly where the body that is up stands, so the shadows always point away from what is seen in the sky.
   q is how dark the sky is, 0 (day) to 1 (night), and follows only from the height of the sun. */
'use strict';
const SKY = (T3, o, hemi, render, north) => {
  const TAN = Math.tan(19 * Math.PI / 180), MS = 7500, RAD = Math.PI / 180, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
  const lin = c => new T3.Color(c).convertSRGBToLinear(), u = { R: { value: new T3.Vector3() }, U: { value: new T3.Vector3() }, F: { value: new T3.Vector3() }, k: { value: new T3.Vector3() }, low: { value: 0 }, q: { value: 0 }, sun: { value: new T3.Vector2() }, moon: { value: new T3.Vector2() }, px: { value: 1 } };
  const mat = new T3.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: `uniform vec3 R,U,F,k; varying vec3 d; void main(){ d = F + R*(position.x*k.x + k.z) + U*position.y*k.y; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `precision highp float; varying vec3 d; uniform float low,q,px; uniform vec2 sun,moon;
float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
float fb(vec2 p){ return n(p)*.5 + n(p*2.1+7.)*.27 + n(p*4.3+3.)*.15 + n(p*8.7)*.08; }
float K = 1.;
float down(float a, float b, float x){ return 1.-smoothstep(a,b,x); }
vec2 gap(vec2 a, vec2 b){ float x = a.x-b.x; x = mod(x+3.14159265, 6.2831853)-3.14159265; return vec2(x*cos(clamp(a.y*K-low,-1.5,1.5)), (a.y-b.y)*K); }
void main(){ vec3 v = normalize(d); K = 1.+low/1.5707963; vec2 a = vec2(atan(v.x, v.z), (asin(clamp(v.y,-1.,1.)) + low)/K); // a.y = 0 where the ground ends, true height overhead
  float e = max(a.y, 0.), g = 1.-exp(-e*3.4), day = 1.-smoothstep(.08,.5,q), nig = smoothstep(.45,.85,q), dusk = clamp(1.-day-nig, 0., 1.), to = .5+.5*cos(a.x-sun.x);
  vec3 c = day*mix(vec3(.84,.93,.99), vec3(.36,.65,.93), g) + nig*mix(vec3(.15,.215,.37), vec3(.03,.05,.13), g) + dusk*mix(mix(mix(vec3(.72,.50,.56),vec3(1.,.60,.31),to), mix(vec3(.50,.42,.58),vec3(.84,.45,.50),to), smoothstep(0.,.16,e)), vec3(.20,.22,.44), smoothstep(.1,.5,e));
  vec2 s = gap(a, sun); float r = length(s), up = smoothstep(-.012,.006,a.y), warm = down(.04,.42,sun.y), on = smoothstep(-.1,.0,sun.y);
  c = mix(c, vec3(1.,mix(.95,.62,warm),mix(.78,.28,warm)), clamp(exp(-r*r*420.)*.5 + exp(-r*9.)*mix(.32,.55,warm),0.,1.)*on);
  float st = 0.; if (q > .5) { vec2 z = vec2(a.x*46., a.y*46.), i = floor(z); float w = h(i), b = h(i+9.7); vec2 f = fract(z)-.25-.5*vec2(h(i+3.1),h(i+5.3)); st = step(.80,w)*down(0., px*46.*(.7+b), length(f))*(.35+.65*b); }
  vec2 m = gap(a, moon); float mr = length(m), disc = down(.0220,.0235,mr); c += vec3(1.)*st*nig*smoothstep(.0,.14,a.y)*(1.-down(.02,.04,mr));
  c += vec3(.55,.66,.95)*(exp(-mr*mr*260.)*.20 + exp(-mr*9.)*.10)*nig;
  float cr = .9 + .1*n(m*150.) - .13*down(.005,.0075,length(m-vec2(-.007,.005))) - .1*down(.004,.006,length(m-vec2(.007,-.006))) - .08*down(.0025,.004,length(m-vec2(.006,.009)));
  c = mix(c, vec3(1.,.97,.88)*cr, disc*up*smoothstep(.5,.62,q));
  c = mix(c, mix(vec3(1.,.995,.93), vec3(1.,.74,.36), warm), down(.0235,.0285,r)*up*on);
  float x = a.x+3.14159265; float cl = smoothstep(.47,.78, mix(fb(vec2(x*3.6, a.y*10.)+3.), fb(vec2((x-6.2831853)*3.6, a.y*10.)+3.), smoothstep(4.6,6.2831853,x)))*smoothstep(.015,.12,a.y)*down(.6,1.3,a.y);
  c = mix(c, day*vec3(1.) + dusk*vec3(1.,.70,.58) + nig*vec3(.17,.22,.36), cl*(.72*day+.5*dusk+.32*nig));
  gl_FragColor = vec4(c + (h(gl_FragCoord.xy*.013)-.5)/200., 1.); }` });
  const quad = new T3.Mesh(new T3.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; quad.renderOrder = -10; o.scene.add(quad);
  // soft edge for the ground disc
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x2 = cv.getContext('2d'), gd = x2.createRadialGradient(128, 128, 70, 128, 128, 127); gd.addColorStop(0, '#fff'); gd.addColorStop(1, '#000'); x2.fillStyle = gd; x2.fillRect(0, 0, 256, 256); const edge = new T3.CanvasTexture(cv);
  // building colours, day → night
  const PAIR = [['#d3cdc1', '#59606b'], ['#8fa9bb', '#26303d'], ['#c9c3b7', '#30353e'], ['#c3c8cf', '#6a7079'], ['#b9bdc4', '#6a7079'], ['#989ea7', '#4c525b'], ['#8c929b', '#4c525b'], ['#b9b6ae', '#7a808a'], ['#a9a396', '#444a53']].map(p => p.map(lin));
  // way across the sky, w 0 (rise) to 1 (set), REST = where it stands when nothing moves; angles from south, east positive
  const REST = 0.35, PEAK = 58, REST_AZ = 35, W = { sun: [105, -122], moon: [105, -122] };
  // near the horizon it goes almost straight up or down, as it does close to the equator
  const way = (n, w) => [(w < REST ? mix(W[n][0], REST_AZ, ss(0.03, REST + 0.12, w) / ss(0.03, REST + 0.12, REST)) : mix(REST_AZ, W[n][1], ss(REST - 0.12, 0.93, w) - (1 - ss(REST, 0.93, w)) * ss(REST - 0.12, 0.93, REST))) * RAD + north(), PEAK * Math.sin(Math.PI * w) * RAD];
  // quick while high, slow near the horizon; points are [h, w, speed]
  const run3 = P => x => { x = clamp(x, P[0][0], P[P.length - 1][0]); const i = Math.max(1, P.findIndex(p => p[0] >= x)), [a, A, m] = P[i - 1], [b, B, n] = P[i], d = b - a, t = (x - a) / d, t2 = t * t, t3 = t2 * t; return A * (2 * t3 - 3 * t2 + 1) + m * d * (t3 - 2 * t2 + t) + B * (3 * t2 - 2 * t3) + n * d * (t3 - t2); };
  const setting = run3([[0, REST, 1.6], [0.28, 0.922, 0.6], [0.52, 1.05, 0.6], [0.62, 1.16, 1.3]]), rising = run3([[0.38, -0.16, 1.3], [0.48, -0.05, 0.6], [0.72, 0.078, 0.6], [1, REST, 0.6]]);
  let C = [0, 0, 0], at = 0, h = 0, q = 0, to = -1, raf = 0, S = 1, pairs = [], tubes = [], b0 = 0, old = null, flip = -1e9; // at: 0 left the sun at rest, 1 the moon; h: how far on to the other
  const shade = () => ss(0.12, 0.75, q);
  function light() { const sun = way('sun', at ? rising(h) : setting(h)), moon = way('moon', at ? setting(h) : rising(h)), e = sun[1] / RAD; q = e >= 0 ? 0.32 * (1 - clamp(e / 24)) : 0.32 + 0.68 * clamp(-e / 20); u.q.value = q; u.sun.value.set(...sun); u.moon.value.set(...moon);
    const day = sun[1] > 0, [az, el] = day ? sun : moon, y = Math.max(el, 5 * RAD), L = o.sun, D = S * 2.3; L.position.copy(L.target.position).add(new T3.Vector3(Math.sin(az) * Math.cos(y), Math.sin(y), Math.cos(az) * Math.cos(y)).multiplyScalar(D));
    L.intensity = (day ? 0.95 : 0.62) * ss(0, 14 * RAD, el); L.color.copy(day ? lin('#ff9a4d').lerp(lin('#ffffff'), ss(2 * RAD, 32 * RAD, el)) : lin('#c9d6ff'));
    hemi.intensity = 0.75 - 0.12 * Math.sin(Math.PI * q) - 0.05 * q; hemi.color.set(0xffffff).lerp(lin('#ffc9a3'), Math.sin(Math.PI * clamp(q / 0.6)) * 0.6).lerp(lin('#c6d2f5'), ss(0.45, 1, q));
    const b = shade(); for (const [m, d, n] of pairs) m.color.copy(d).lerp(n, b); const f = Math.abs(to - b0) < 1e-6 ? 1 : clamp((b - b0) / (to - b0));
    for (const [a, x, z] of tubes) { for (let i = 0; i < z.length; i++) a.array[i] = x[i] + (z[i] - x[i]) * f; a.needsUpdate = true; } }
  const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches || document.hidden;
  function stop() { cancelAnimationFrame(raf); raf = 0; at = to; h = 0; b0 = to; light(); tubes = []; }
  // it sets, and rises, on the part of the western, or eastern, horizon nearest to the view
  const toward = (x, lo, hi) => { const e = o.r.domElement.parentElement, w = Math.max(1, e.clientWidth), t = Math.max(1, e.clientHeight), a = o.th + Math.PI - Math.atan((x + (w > 480 ? 150 / w : 0)) * TAN * w / t) - north(), m = (lo + hi) / 2 * RAD; return clamp(m + Math.atan2(Math.sin(a - m), Math.cos(a - m)), lo * RAD, hi * RAD) / RAD; };
  function run() { if (!raf) { const a = at ? 'moon' : 'sun', b = at ? 'sun' : 'moon'; W[a][1] = toward(-0.74, -137, -62); W[b][0] = toward(0.5, 62, 137); }
    cancelAnimationFrame(raf); const a = h, b = to === at ? 0 : 1, T = MS * Math.abs(b - a), t0 = performance.now(); if (T < 1) return stop();
    const go = t => { const k = clamp((t - t0) / T); if (k >= 1) { stop(); return render(); } h = mix(a, b, mix(k, k * k * (3 - 2 * k), 0.5)); light(); raf = requestAnimationFrame(go); render(); }; raf = requestAnimationFrame(go); }
  return {
    get q() { return q; }, get sun() { return u.sun.value.toArray(); }, get moon() { return u.moon.value.toArray(); }, show: v => { quad.visible = v; }, get busy() { return !!raf; }, edge, flip: () => { flip = performance.now(); },
    keep(g) { old = g ? g.children.filter(m => m.instanceColor).map(m => m.instanceColor.array.slice()) : null; },
    set(g, dark, size, c) { S = size; C = c; const n = dark ? 1 : 0, first = to < 0, turn = !first && n !== to; to = n; if (first) at = b0 = n;
      pairs = []; g.traverse(m => { const k = m.isMesh && !m.isInstancedMesh && m.material.color; if (!k) return; const p = PAIR.find(p => p.some(x => Math.abs(x.r - k.r) + Math.abs(x.g - k.g) + Math.abs(x.b - k.b) < 1e-4)); if (p) pairs.push([m.material, ...p]); }); tubes = [];
      if (turn && performance.now() - flip < 1500 && quad.visible && !still()) { const N = g.children.filter(m => m.instanceColor); if (old && old.length === N.length) N.forEach((m, i) => { if (old[i].length === m.instanceColor.array.length) tubes.push([m.instanceColor, old[i], m.instanceColor.array.slice()]); }); b0 = shade(); light(); run(); } else if (turn) stop(); else { if (raf && !quad.visible) stop(); light(); } old = null; },
    view(cam, w, h, of) { const e = cam.matrixWorld.elements; u.R.value.set(e[0], e[1], e[2]); u.U.value.set(e[4], e[5], e[6]); u.F.value.set(-e[8], -e[9], -e[10]); u.k.value.set(TAN * w / h, TAN, TAN * w / h * 2 * of / w); u.px.value = 2 * TAN / h * 1.6;
      // the ground is a disc, so its far edge, not the true horizon, is where the sky starts
      const p = o.per.position.set(o.tgt.x + o.d * Math.sin(o.ph) * Math.sin(o.th), o.tgt.y + o.d * Math.cos(o.ph), o.tgt.z + o.d * Math.sin(o.ph) * Math.cos(o.th)); u.low.value = Math.atan2(Math.max(0, p.y), Math.hypot(p.x - C[0], p.z - C[2]) + S * 1.9); }
  };
};
