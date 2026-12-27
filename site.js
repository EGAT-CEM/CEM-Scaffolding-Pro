/* Site plan: building outlines and the places where scaffolds stand. Pure geometry, no DOM.
   Plan axes: X to the right, Z down the page (towards the viewer in 3D). Outlines run so that the outward side is on the left-hand turn (ux, uz) -> (-uz, ux). */
const SITE = function () {
  const SH = 'shore', TAU = 2 * Math.PI, num = (v, d, a = -1e4, b = 1e4) => { v = +v; return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }, r3 = v => +v.toFixed(3);
  const area = p => p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q[0] * n[1] - n[0] * q[1]; }, 0) / 2;
  const norm = p => area(p) > 0 ? p.slice().reverse() : p; // outward normal rule above
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const hit = (a, b, c, d) => { const s = (x, y, z) => Math.sign(Math.abs(cross(x, y, z)) < 1e-9 ? 0 : cross(x, y, z)); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
  const simple = p => { const n = p.length; if (n < 3 || Math.abs(area(p)) < 0.01) return false; for (let i = 0; i < n; i++) { if (Math.hypot(p[i][0] - p[(i + 1) % n][0], p[i][1] - p[(i + 1) % n][1]) < 0.05) return false; for (let j = i + 1; j < n; j++) if (hit(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return false; } return true; };
  const inside = (p, q) => { let o = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > q[1]) !== (p[j][1] > q[1]) && q[0] < (p[j][0] - p[i][0]) * (q[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) o = !o; return o; };
  const ptSeg = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); };
  const segSeg = (a, b, c, d) => hit(a, b, c, d) ? 0 : Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));
  const polyDist = (p, q) => { let m = Infinity; for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) m = Math.min(m, segSeg(p[i], p[(i + 1) % p.length], q[j], q[(j + 1) % q.length])); return m; };
  const mid = p => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];

  /* ---------- shapes ---------- */
  const outline = (s, n = 72) => s.k === 'circle' ? Array.from({ length: n }, (_, i) => { const a = -i / n * TAU; return [s.x + s.r * Math.cos(a), s.z + s.r * Math.sin(a)]; }) : s.p;
  const regular = (x, z, r, n) => norm(Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * TAU + Math.PI / 2; return [r3(x + r * Math.cos(a)), r3(z + r * Math.sin(a))]; }));
  const beam = (a, b, w) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / L * w / 2, (b[0] - a[0]) / L * w / 2]; return norm([[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]].map(p => p.map(r3))); };
  const TPL = {
    rect: ['สี่เหลี่ยม', () => ({ p: [[0, 0], [16, 0], [16, 10], [0, 10]], h: 12 })], L: ['ตัว L', () => ({ p: [[0, 0], [20, 0], [20, 8], [8, 8], [8, 18], [0, 18]], h: 12 })],
    U: ['ตัว U', () => ({ p: [[0, 0], [24, 0], [24, 16], [17, 16], [17, 7], [7, 7], [7, 16], [0, 16]], h: 12 })], T: ['ตัว T', () => ({ p: [[0, 0], [22, 0], [22, 7], [14.5, 7], [14.5, 17], [7.5, 17], [7.5, 7], [0, 7]], h: 12 })],
    tri: ['สามเหลี่ยม', () => ({ p: [[0, 12], [7, 0], [14, 12]], h: 10 })], hex: ['หกเหลี่ยม', () => ({ p: regular(0, 0, 7, 6), h: 10 })], oct: ['แปดเหลี่ยม', () => ({ p: regular(0, 0, 8, 8), h: 10 })],
    tank: ['ถังทรงกระบอก', () => ({ k: 'circle', x: 0, z: 0, r: 7, h: 12, tank: true })], beam: ['คานลอย', () => ({ p: beam([0, 0], [12, 0], 0.6), y0: 6, h: 1 })], slab: ['แผ่นพื้นลอย', () => ({ p: [[0, 0], [10, 0], [10, 5], [0, 5]], y0: 6, h: 0.3 })] };
  const bounds = l => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of l) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return isFinite(b[0]) ? b : [-8, -6, 8, 6]; };
  function template(k, site) { const s = shape(TPL[k][1]()); if (site.sh.length) { const b = bounds(site.sh.flatMap(q => outline(q))), c = bounds(outline(s)); move(s, r3(Math.ceil(b[2] + 5 - c[0])), r3(b[1] - c[1])); } return s; }
  const move = (s, dx, dz) => { if (s.k === 'circle') { s.x = r3(s.x + dx); s.z = r3(s.z + dz); } else s.p = s.p.map(q => [r3(q[0] + dx), r3(q[1] + dz)]); return s; };
  function shape(o) { if (!o || typeof o !== 'object') return null; const b = { k: o.k === 'circle' ? 'circle' : 'poly', n: String(o.n ?? '').slice(0, 40), y0: num(o.y0, 0, 0, 200), h: num(o.h, 10, 0.1, 200) };
    if (b.k === 'circle') return { ...b, tank: !!o.tank, x: num(o.x, 0), z: num(o.z, 0), r: num(o.r, 5, 0.3, 100) };
    const p = Array.isArray(o.p) ? o.p.slice(0, 40).filter(Array.isArray).map(q => [num(q[0], 0), num(q[1], 0)]) : []; return simple(p) ? { ...b, p: norm(p) } : null; }
  const edges = s => s.k === 'circle' ? [] : s.p.map((a, i) => { const b = s.p[(i + 1) % s.p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; return { i, a, b, L, u, n: [-u[1], u[0]] }; });
  const floating = s => s.y0 > 1.5;

  /* ---------- where a scaffold stands: local x along the wall, local z away from it ---------- */
  const gapOf = c => c.type === 'bracket' ? 0.06 : c.std === 'dpt' && c.type === 'tied' ? Math.max(0.05, c.gap) : 0.3;
  const face = (s, u) => { const e = edges(s)[u.e]; if (!e) return null; return u.in ? { ...e, a: e.b, b: e.a, u: e.u.map(v => -v), n: e.n.map(v => -v) } : e; };
  const lenX = c => c.nx * c.bay, depth = c => c.type === 'birdcage' || c.type === 'hang' ? c.nz * c.bayZ : c.width;
  const spanX = c => c.type === 'tower' ? c.bay : lenX(c);
  function place(site, u, c) { // origin and direction cosines of the local frame
    const s = site.sh[u.s];
    if (u.k === 'face') { const e = face(s, u), g = gapOf(c), o = u.a + (u.b - u.a - lenX(c)) / 2; return { x: e.a[0] + e.u[0] * o + e.n[0] * g, z: e.a[1] + e.u[1] * o + e.n[1] * g, c: e.u[0], s: e.u[1] }; }
    if (u.k === 'arc') { const m = (u.a + u.b) / 2 * Math.PI / 180, d = u.in ? -1 : 1, n = [Math.cos(m) * d, Math.sin(m) * d], x = [n[1], -n[0]], r = s.r + d * gapOf(c), X = lenX(c) / 2; return { x: s.x + n[0] * d * r - x[0] * X, z: s.z + n[1] * d * r - x[1] * X, c: x[0], s: x[1] }; }
    const a = (u.r || 0) * Math.PI / 180, C = Math.cos(a), S = Math.sin(a), X = spanX(c) / 2, Z = depth(c) / 2; return { x: u.x - C * X + S * Z, z: u.z - S * X - C * Z, c: C, s: S }; }
  const world = (P, x, z) => [P.x + P.c * x - P.s * z, P.z + P.s * x + P.c * z];
  const local = (P, X, Z) => [(X - P.x) * P.c + (Z - P.z) * P.s, -(X - P.x) * P.s + (Z - P.z) * P.c];
  function plan(c) { // local plan of every bay column: quads
    if (c.type === 'tied' && c.curve) { const n = c.nx, R = c.curve, Rm = Math.max(Math.abs(R), Math.abs(R + c.width)), t = 2 * Math.asin(Math.min(1, c.bay / 2 / Rm)) * Math.sign(R), X = n * c.bay / 2, p = (i, z) => { const a = (i - n / 2) * t; return [X + (R + z) * Math.sin(a), (R + z) * Math.cos(a) - R]; }; return Array.from({ length: n }, (_, i) => [p(i, 0), p(i + 1, 0), p(i + 1, c.width), p(i, c.width)]); }
    const X = spanX(c), Z = depth(c); return [[[0, 0], [X, 0], [X, Z], [0, Z]]]; }
  const quads = (site, u, c) => { const P = place(site, u, c); return plan(c).map(q => q.map(p => world(P, ...p))); };
  const meets = (a, b, gap) => polyDist(a, b) < gap || inside(a, mid(b)) || inside(b, mid(a));
  function clear(site, q, skip, top, gap) { // does a footprint stay off the buildings and the other scaffolds?
    for (let i = 0; i < site.sh.length; i++) { const s = site.sh[i]; if (s.y0 > top) continue; const o = outline(s); if (polyDist(q, o) < gap - 0.02 || (inside(o, mid(q)) && skip.in !== i)) return false; if (skip.in === i && !inside(o, mid(q))) return false; }
    return !site.u.some((v, i) => i !== skip.u && v.c && quads(site, v, v.c).some(w => meets(w, q, 0.1))); }

  /* ---------- fitting ---------- */
  const PER = 20; // bays in one unit; longer runs are split
  function fitBays(L, bay, fixed) { if (fixed) return { nx: Math.max(1, Math.min(30, Math.floor(L / bay + 0.01))), bay }; const nx = Math.max(1, Math.min(40, Math.ceil(L / bay - 0.02))); return { nx, bay: Math.min(3.5, Math.max(0.6, Math.floor(L / nx * 1000 + 1e-6) / 1000)) }; }
  function fit(site, u, c) { // adjust the grid of c to the stretch u.a..u.b
    const s = site.sh[u.s];
    if (u.k === 'face') return { ...c, ...fitBays(u.b - u.a, c.bay, c.type === 'frame'), curve: 0 };
    if (u.k === 'arc') { const d = u.in ? -1 : 1, R = s.r + d * gapOf(c), Rm = u.in ? R : R + c.width, A = (u.b - u.a) * Math.PI / 180, full = 2 * Math.asin(Math.min(1, c.bay / 2 / Rm)), nx = Math.max(A > 3 ? 3 : 1, Math.min(40, Math.ceil(A / full - 0.02))); return { ...c, type: 'tied', nx, bay: Math.min(3.5, Math.floor(2 * Rm * Math.sin(Math.min(Math.PI, A / nx) / 2) * 1000 + 1e-6) / 1000), curve: r3(d * R) }; }
    return { ...c, curve: 0 }; }
  function stretch(site, u, c, top) { // usable part of a face: from corner to corner, over a corner where the neighbour already has a scaffold
    const s = site.sh[u.s], e = face(s, u), g = gapOf(c), w = c.type === 'bracket' || c.type === 'frame' || c.type === 'tied' ? c.width : 1.2, me = site.u.indexOf(u), n = s.p.length;
    const ext = end => { const j = (u.e + ((end === 1) !== !!u.in ? 1 : n - 1)) % n, nb = site.u.some(v => v !== u && v.s === u.s && v.k === 'face' && v.e === j && !!v.in === !!u.in); if (!nb) return 0; const o = face(s, { e: j, in: u.in }), [p, q] = end ? [e.u, o.u] : [o.u, e.u], t = Math.atan2(p[1] * q[0] - p[0] * q[1], p[0] * q[0] + p[1] * q[1]); return t > 0.05 ? (g + w) * Math.tan(Math.min(t, 2.1) / 2) : 0; };
    let a = -ext(0), b = e.L + ext(1); const q = (x, y) => [[x, g], [y, g], [y, g + w], [x, g + w]].map(([p, d]) => [e.a[0] + e.u[0] * p + e.n[0] * d, e.a[1] + e.u[1] * p + e.n[1] * d]), ok = (x, y) => clear(site, q(x, y), { u: me, in: u.in ? u.s : -1 }, top, g);
    while (b - a > 0.6 && !ok(a, a + 0.3)) a += 0.05; while (b - a > 0.6 && !ok(b - 0.3, b)) b -= 0.05;
    return b - a <= 0.6 ? null : { a: r3(a), b: r3(b), ok: ok(a, b) }; }
  const levels = (h, c, air) => { const n = Math.max(1, Math.min(25, Math.floor((h - 1 - c.lift1) / c.lift + 1.3))); return n; };
  function rect(s) { // tightest rectangle along the longest side
    const o = outline(s), e = s.k === 'circle' ? { u: [1, 0] } : edges(s).reduce((a, b) => b.L > a.L + 1e-6 ? b : a), u = e.u[0] < -1e-9 || (Math.abs(e.u[0]) < 1e-9 && e.u[1] < 0) ? e.u.map(v => -v) : e.u, A = o.map(p => p[0] * u[0] + p[1] * u[1]), B = o.map(p => -p[0] * u[1] + p[1] * u[0]), a = (Math.min(...A) + Math.max(...A)) / 2, b = (Math.min(...B) + Math.max(...B)) / 2;
    return { L: Math.max(...A) - Math.min(...A), W: Math.max(...B) - Math.min(...B), x: r3(a * u[0] - b * u[1]), z: r3(a * u[1] + b * u[0]), r: r3(Math.atan2(u[1], u[0]) * 180 / Math.PI) }; }
  function setup(site, u, c0) { // configuration of a newly placed scaffold; c0 gives loads, tubes and preferences
    const s = site.sh[u.s], c = { ...c0, removed: [], tieFlip: [], added: [], curve: 0, tieLo: 0, tieHi: 999 };
    if (u.k === 'face' && c.type === 'bracket') { c.lifts = 1; c.decks = [1]; c.elev = Math.max(2, r3(s.y0 + s.h - 1.2)); return fit(site, u, c); }
    if (u.k === 'face' || u.k === 'arc') { c.lifts = levels(s.y0 + s.h, c); c.decks = c.lifts > 1 ? [c.lifts - 1, c.lifts] : [1]; c.tieLo = s.y0; c.tieHi = r3(s.y0 + s.h); return fit(site, u, c); }
    if (u.k === 'under') { const q = rect(s), H = s.y0 - 1.9, M = 0.6; Object.assign(u, { x: q.x, z: q.z, r: q.r }); c.type = 'birdcage'; c.lifts = Math.max(1, Math.min(25, Math.round(H / 2))); c.lift = c.lift1 = Math.min(3, Math.max(0.5, Math.floor(H / c.lifts * 100) / 100)); c.decks = [c.lifts];
      const f = (L, m) => { const n = Math.max(1, Math.min(m, Math.ceil(L / 1.8 - 0.02))); return [n, Math.min(3.5, Math.max(0.6, r3(L / n)))]; }; [c.nx, c.bay] = f(q.L + 2 * M, 30); [c.nz, c.bayZ] = f(q.W + 2 * M, 12); return c; }
    if (u.k === 'hang') { const q = rect(s); Object.assign(u, { x: q.x, z: q.z, r: q.r }); const f = (L, t, m) => { const n = Math.max(1, Math.min(m, Math.ceil(L / t - 0.02))); return [n, Math.min(3.5, Math.max(0.6, r3(L / n)))]; }; Object.assign(c, { type: 'hang', lifts: 1, decks: [1], hangL: 2, elev: Math.max(1.5, r3(s.y0 - 2)), planEvery: 1, nLoad: 1 }); [c.nx, c.bay] = f(q.L, 1.2, 30); [c.nz, c.bayZ] = f(Math.max(1.2, q.W), 1.5, 12); return c; }
    return c; }
  function split(L, c) { return Math.max(1, Math.ceil(L / c.bay / PER - 0.02)); }
  function addFace(site, s, e, inn, c, whole = true) { // returns the new units, or null when nothing fits
    const probe = { s, k: 'face', e, in: inn }, x = stretch(site, probe, c, site.sh[s].y0 + site.sh[s].h); if (!x) return null; const m = split(x.b - x.a, c), g = m > 1 ? 0.15 : 0, l = (x.b - x.a - g * (m - 1)) / m;
    return Array.from({ length: m }, (_, i) => ({ s, k: 'face', e, in: inn, a: r3(x.a + i * (l + g)), b: r3(x.a + i * (l + g) + l), whole, part: [i, m], mid: !x.ok })); }
  function addArc(site, s, a, b, inn, c) { const q = site.sh[s], d = inn ? -1 : 1, R = q.r + d * gapOf(c), Rm = inn ? R : R + c.width; if (inn && R - c.width < 0.5) return null; const full = b - a >= 359.9, m = split((b - a) * Math.PI / 180 * Rm, c), g = full || m > 1 ? 0.15 / Math.min(R, inn ? R - c.width : R) * 180 / Math.PI : 0, l = (b - a - g * (full ? m : m - 1)) / m;
    return Array.from({ length: m }, (_, i) => ({ s, k: 'arc', in: inn, a: r3(a + i * (l + g)), b: r3(a + i * (l + g) + l), whole: full, part: [i, m] })); }
  function refit(site, u) { // after the building changed: same place, new size. false = no longer possible
    const s = site.sh[u.s]; if (!s) return false;
    if (u.k === 'face') { if (!face(s, u)) return false; if (floating(s)) return false; if (u.whole) { const x = stretch({ ...site, u: site.u.filter(v => v === u || !(v.k === 'face' && v.s === u.s && v.e === u.e && !!v.in === !!u.in)) }, u, u.c, s.y0 + s.h); if (!x) return false; const [i, m] = u.part || [0, 1], g = m > 1 ? 0.15 : 0, l = (x.b - x.a - g * (m - 1)) / m; u.a = r3(x.a + i * (l + g)); u.b = r3(u.a + l); u.mid = !x.ok; } else { const L = face(s, u).L; u.b = Math.min(u.b, r3(L + 2)); if (u.b - u.a < 0.6) return false; } }
    if (u.k === 'arc' && (s.k !== 'circle' || (u.in && s.r - 0.3 - u.c.width < 0.5))) return false; if (u.k === 'free') return true;
    if ((u.k === 'under' || u.k === 'hang') && !floating(s)) return false; u.c = setup(site, u, u.c); return true; }
  const label = (site, i) => 'A' + (i + 1);
  const where = (site, u) => { const s = site.sh[u.s], nm = s && (s.n || 'รูป ' + (u.s + 1)); return u.k === 'face' ? `${nm} ผนัง ${u.e + 1}${u.in ? ' ด้านใน' : ''}` : u.k === 'arc' ? `${nm} ${u.in ? 'ภายใน ' : ''}${Math.round(u.a)}°–${Math.round(u.b)}°` : u.k === 'under' ? `ใต้ ${nm}` : u.k === 'hang' ? `แขวนใต้ ${nm}` : 'จุดอิสระ'; };
  const KINDS = { face: ['tied', 'frame', 'bracket'], arc: ['tied'], under: ['birdcage'], hang: ['hang'], free: ['tower', 'birdcage'] };
  function warn(site, u) { const o = [], c = u.c, s = site.sh[u.s], top = c.type === 'hang' ? 0 : 1e9; if (u.mid) o.push('มีสิ่งกีดขวางกลางแนว'); if (!s && u.k !== 'free') return o;
    const Q = quads(site, u, c); if (site.u.some(v => v !== u && v.c && quads(site, v, v.c).some(w => Q.some(q => meets(w, q, 0.02))))) o.push('ซ้อนกับนั่งร้านอื่น');
    if (u.k === 'free' || u.k === 'under') { const H = c.lift1 + (c.lifts - 1) * c.lift + 1; if (site.sh.some((b, i) => i !== (u.k === 'under' ? u.s : -1) && b.y0 < H && Q.some(q => meets(q, outline(b), 0.02)))) o.push('ชนอาคาร'); }
    if (u.k === 'face' || u.k === 'arc') { const H = c.lift1 + (c.lifts - 1) * c.lift; if (H > s.y0 + s.h + 0.01) o.push('สูงกว่าผนัง ส่วนที่เกินยึดไม่ได้'); if (site.sh.some((b, i) => i !== u.s && b.y0 < H && Q.some(q => meets(q, outline(b), 0.05)))) o.push('ชนอาคารอื่น'); if (s.h + s.y0 - H > 3) o.push('พื้นบนสุดต่ำกว่ายอดผนังเกิน 3 m'); }
    if (u.k === 'hang' && c.bayZ * c.nz > rect(s).W + 0.05) o.push('แท่นแขวนกว้างกว่าคาน จุดแขวนริมต้องมีคานช่วย');
    return o; }
  return { TPL, PER, KINDS, area, norm, simple, inside, polyDist, outline, regular, beam, bounds, template, move, shape, edges, floating, gapOf, face, place, world, local, plan, quads, clear, fit, stretch, rect, setup, addFace, addArc, refit, label, where, warn, meets, mid, num, r3 };
}();
if (typeof module !== 'undefined') module.exports = SITE;
