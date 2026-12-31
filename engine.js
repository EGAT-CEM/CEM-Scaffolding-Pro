/* Scaffold structural engine: geometry, 3D frame analysis (second order), checks to BS EN 12811-1 / BS EN 1993-1-1
   or DPT 1571-62 (มยผ. 1571-62, cfg.std = 'dpt': service loads x 2.0 against nominal AISC 360-10 strength).
   Units: kN, m. x = along the scaffold, y = up, z = across (tied scaffold: building face at z < 0).
   Everything lives in one function so the page can run it in a blob worker. */
function ENGINE() {
  const E = 210e6, Gs = 81e6;
  const CLASSES = { // BS EN 12811-1 Table 3: q, point load 500x500, partial-area load, partial-area factor, out-of-service fraction
    1: { q: 0.75, P: 1.5, q2: 0, ap: 0, out: 0 }, 2: { q: 1.5, P: 1.5, q2: 0, ap: 0, out: 0.25 },
    3: { q: 2, P: 1.5, q2: 0, ap: 0, out: 0.25 }, 4: { q: 3, P: 3, q2: 5, ap: 0.4, out: 0.5 },
    5: { q: 4.5, P: 3, q2: 7.5, ap: 0.4, out: 0.5 }, 6: { q: 6, P: 3, q2: 10, ap: 0.5, out: 0.5 }
  };
  const TERRAIN = { 0: [0.003, 1], 1: [0.01, 1], 2: [0.05, 2], 3: [0.3, 5], 4: [1, 10] };

  // มยผ. 1571-62 Table 3 (kN/m2); P = ค7 worker 784 N, worker + loaded barrow 2,157 N
  const DUTY = { light: { q: 1.471, P: 0.784 }, medium: { q: 1.961, P: 0.784 }, heavy: { q: 2.452, P: 2.157 }, special: { q: 2.942, P: 2.157 } };
  const PLANK = { 32: 1, 38: 1.5, 50: 2, 63: 2.5 }; // Table 2: thickness mm -> max span m
  const ALLOW = { // annex ค: allowable loads in N, [length, value]
    4: { name: 'ค2 ท่อเหล็ก 48.3 × 4.0', pt: [[.225, 10689], [.3, 8012], [.45, 5334], [.6, 4001], [.675, 3550], [.9, 2657], [1.125, 2118], [1.2, 1981], [1.35, 1853], [1.5, 1569], [1.575, 1500], [1.8, 1294], [2.025, 1147], [2.1, 1098], [2.25, 1030], [2.4, 951], [2.7, 843], [3, 745]],
      udl: [[.225, 21387], [.3, 16033], [.45, 10669], [.6, 7982], [.675, 7119], [.9, 5325], [1.125, 4236], [1.2, 3981], [1.35, 3520], [1.5, 3158], [1.575, 2971], [1.8, 2589], [2.025, 2285], [2.1, 2187], [2.25, 2020], [2.4, 1893], [2.7, 1667], [3, 1491]],
      strut: [[.3, 46873], [.6, 45304], [.9, 42646], [1.2, 38665], [1.5, 33537], [1.8, 27545], [2.1, 21907], [2.4, 17455], [2.7, 14091]] },
    3.2: { name: 'ค3 ท่อเหล็ก 48.3 × 3.2', pt: [[.225, 8992], [.3, 6737], [.45, 4472], [.6, 3363], [.675, 2981], [.9, 2255], [1.125, 1775], [1.2, 1667], [1.35, 1559], [1.5, 1314], [1.575, 1255], [1.8, 1079], [2.025, 961], [2.1, 922], [2.25, 863], [2.4, 804], [2.7, 706], [3, 628]],
      udl: [[.225, 17994], [.3, 13464], [.45, 8963], [.6, 6707], [.675, 5982], [.9, 4472], [1.125, 3560], [1.2, 3344], [1.35, 2952], [1.5, 2648], [1.575, 2491], [1.8, 2167], [2.025, 1922], [2.1, 1834], [2.25, 1696], [2.4, 1589], [2.7, 1402], [3, 1245]],
      strut: [[.3, 37949], [.6, 36674], [.9, 34537], [1.2, 31281], [1.5, 27163], [1.8, 22309], [2.1, 17739], [2.4, 14140], [2.7, 11414]] }
  };
  const allow = (t, kind, L) => { // kN, linear between rows; null beyond the table (never extrapolated)
    const a = ALLOW[t]?.[kind]; if (!a || !(L > 0) || L > a[a.length - 1][0] + 1e-9) return null; if (L <= a[0][0]) return a[0][1] / 1000;
    const i = a.findIndex(r => r[0] >= L - 1e-9), [x0, y0] = a[i - 1], [x1, y1] = a[i]; return (y0 + (y1 - y0) * Math.min(1, (L - x0) / (x1 - x0))) / 1000;
  };
  const CONC = 25.005; // fresh reinforced concrete kN/m3, annex ค7
  const live = c => c.type === 'gondola' ? { q: c.gRL / (c.nx * c.bay * c.width), P: 1, q2: 0, ap: 0, out: 0.25 } : c.std === 'dpt' ? { ...DUTY[c.duty], ...(c.duty === 'special' ? { q: Math.max(2.942, c.qSpec) } : {}), q2: 0, ap: 0, out: 0.25 } : CLASSES[c.cls];

  const DEFAULTS = {
    std: 'bs', duty: 'medium', qSpec: 3, nLoad: 2, plankT: 50, rCoup: 6.178, sCoup: 6.178, baseCap: 29.4, hRail: 1, footH: 0.2, gap: 0.2, power: 0, soleT: 50, wind: 'en',
    slab: 0.2, gForm: 0.5, qCon: 1.471, uExt: 0.25, mobile: false,
    elev: 10, hangL: 2, hangSWL: 6.1, brD: 0.8, ancSWL: 6.1, over: 0.2, accT: 3.2, frameCap: 30.69, frameP: 3.334, pinSWL: 3,
    unit: 'kN', hanger: 'tube', ropeD: 10, ropeMBL: 58.4, ropeEff: 0.8, sfRope: 6, roofH: 30, gRL: 4, gPers: 2, gCant: 0, hoistW: 0.6, hoistWLL: 6.3, stallK: 1.5, obA: 1.3, obB: 4.6, obH: 150, obT: 5, cwW: 7.5, sfRig: 4,
    name: 'นั่งร้านตัวอย่าง', type: 'tied', nx: 8, bay: 2, nz: 3, bayZ: 2, width: 1.2, eqX: 8, eqZ: 6,
    lifts: 6, lift1: 2, lift: 2, decks: [5, 6], nInt: 1, boardMax: 1.5, gDeck: 0.25,
    curve: 0, tieLo: 0, tieHi: 999, access: 'lean', landH: 6, stdL: 6, ledL: 6, RsT: 9, RsM: 1.4, ecc: 52, od: 48.3, t: 4, fy: 235, joint: 'tf', kj: 0, Rra: 15, Rsw: 15,
    braceEvery: 4, zBraceEvery: 2, planEvery: 2,
    tieV: 2, tieH: 2, stagger: true, tieX: true, tieSWL: 6.1,
    cls: 3, vb: 25, terrain: 2, cprob: 1, cs: 1, clad: 'none', cf: 1.3, qWork: 0.2, phi: 0.005,
    soleA: 0.1, soil: 100, ballast: 0, gM: 1.1, alphaImp: 0.49,
    removed: [], tieFlip: [], added: []
  };

  function section(od, t) {
    const D = od / 1000, d = D - 2 * t / 1000, p = Math.PI;
    const A = p / 4 * (D * D - d * d), I = p / 64 * (D ** 4 - d ** 4);
    return { D, A, I, J: 2 * I, W: 2 * I / D, Wpl: (D ** 3 - d ** 3) / 6, i: Math.sqrt(I / A), g: A * 78.5 };
  }
  const every = (n, m) => { const s = new Set([0, n - 1]); if (m > 0) for (let i = 0; i < n; i += m) s.add(i); return s; };

  function qp(c, y) {
    if (c.wind === 'mr6') return (y <= 10 ? 0.5 : y <= 20 ? 0.8 : y <= 40 ? 1.2 : 1.6) * c.cprob; // Ministerial Regulation No. 6
    const [z0, zmin] = TERRAIN[c.terrain], z = Math.max(y, zmin, 1);
    const kr = 0.19 * (z0 / 0.05) ** 0.07, ln = Math.log(z / z0), v = kr * ln * c.vb;
    return (1 + 7 / ln) * 0.5 * 1.25 * v * v / 1000 * c.cprob; // kN/m2
  }

  /* splices in the standards: next to a beam (0.30 m above or below), pieces no longer than stdL.
     Neighbouring legs use two different patterns so that their splices fall in different lifts. */
  const legPat = p => (p.i + p.k) % 2; // which of the two patterns a leg uses
  function legCuts(c, ys, H, decks) {
    const top = H + (decks.includes(c.lifts) ? 1 : 0), mx = c.stdL, lift = v => ys.findIndex(y => y > v);
    if (c.type === 'frame' || c.type === 'hang' || c.type === 'bracket' || c.type === 'gondola') return { top, of: [[], []], same: false };
    const all = ys.slice(1).flatMap((y, i) => i < c.lifts - 1 ? [y - 0.3, y + 0.3] : [y - 0.3]), cand = a => all.filter(y => y > a + 0.5 && y <= a + mx + 1e-6);
    const run = (used, first) => { const o = []; let a = 0; while (top - a > mx + 1e-6) { const C = cand(a), F = C.filter(y => !used.has(lift(y))), b = !o.length && first != null ? first : (F.length ? F : C).pop() ?? a + mx; o.push(b); a = b; } return o; };
    let best = null; for (const f of top > mx + 1e-6 ? [...cand(0).reverse(), null] : [null]) { const A = run(new Set(), f), used = new Set(A.map(lift)), B = run(used), n = B.filter(y => used.has(lift(y))).length, s = n * 100 + A.length + B.length; if (!best || s < best.s) best = { s, of: [A, B], same: n > 0 }; }
    return { top, of: best.of, same: best.same };
  }

  /* way up: one ladder bay, flights between the working decks, planked rest landings in between, one opening per level */
  const LEAN = 4, STEEP = 4.4, SIDE = 0.38, FOOT = 0.35, OPEN = [0.6, 0.45]; // slope 1:4; EN 12811-1 5.8.3 opening length x width
  function way(c, ys, xs, zs, nx, nz, cell, plan, air) {
    if (c.access === 'none' || c.type === 'shore' || c.type === 'gondola') return null; const decks = c.decks.filter(j => j >= 1 && j <= c.lifts).sort((a, b) => a - b), top = decks[decks.length - 1], lean = c.access !== 'cat'; if (!top) return null; let best = null;
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) if (cell(i, k) && !(c.type === 'ring' && (i === 0 || i === nx - 1) && k > 0 && k < nz - 1)) { const dx = xs[i + 1] - xs[i], s = (dx - SIDE - FOOT) * 10 - (plan(i, k) ? 3 : 0) + (i + k) * 1e-3; if (!best || s > best.s + 1e-9) best = { s, i, k }; }
    if (!best) return null; const { i, k } = best, x0 = xs[i], dx = xs[i + 1] - x0, z0 = zs[k], dz = zs[k + 1] - z0, f = (i + k) % 2, Y = j => ys[j], start = air ? decks[0] : 0, ed = lean ? 0.3 : 0.38, fl = [], land = [], mx = Math.min(c.landH, lean ? Math.max(0.1, (dx - SIDE - FOOT) * STEEP) : 99);
    for (let a = start; a < top;) { const d = decks.find(j => j > a); let b = a + 1; while (b < d && Y(b + 1) - Y(a) <= mx + 1e-6) b++; // rest at every working deck and at least every landH
      const h = Y(b) - Y(a), right = lean || fl.length % 2 === 1, run = lean ? Math.max(h / 6, Math.min(h / LEAN, dx - SIDE - FOOT)) : 0, side = right ? f ? 0.75 : 0.25 : f ? 0.25 : 0.75, at = s => z0 + Math.min(Math.max(s * dz, Math.min(ed, dz / 2)), dz - Math.min(ed, dz / 2)), xt = lean ? x0 + dx - SIDE : right ? x0 + dx - 0.16 : x0 + 0.16;
      // the foot stands on boards: if the opening of the flight below is there, this flight goes to the other side of the bay
      const low = fl[fl.length - 1], xf = xt - run, over = z => !!low && xf > low.hole[0] - 0.05 && xf < low.hole[1] + 0.05 && Math.abs(z - low.z) < 0.46, zc = over(at(side)) && !over(at(1 - side)) ? at(1 - side) : at(side);
      const P = Array.from({ length: c.nInt }, (_, r) => x0 + dx * (r + 1) / (c.nInt + 1)), in0 = xt - (lean || right ? 0.15 : 0), lo = P.filter(p => p < in0).pop(), hi = P.find(p => p > xt + (lean || right ? 0 : 0.15)); // the opening runs from one transom to the next, so every cut board still has a bearer
      const h0 = right ? Math.max(lo == null ? -1e9 : lo + 0.03, xt - (lean ? 0.85 : 0.8)) : x0 + 0.04, h1 = right ? x0 + dx - 0.04 : Math.min(hi == null ? 1e9 : hi - 0.03, xt + 0.8);
      fl.push({ a, b, h, run, xt, xf: xt - run, z: zc, right, tight: lean && xt - run < x0 + 0.1, over: over(zc), hole: [h0, h1, zc - (lean ? 0.23 : 0.28), zc + (lean ? 0.23 : 0.28)] }); if (!decks.includes(b)) land.push(b); a = b; }
    return fl.length ? { type: lean ? 'lean' : 'cat', i, k, fl, land } : null; }

  /* splices in the beams (tube & fitting): beside a standard, not in an end bay, and neighbouring beams never in the same bay */
  function beamCuts(c, nodes, members, rail) {
    const out = { runs: [], same: 0, end: 0 }; if (c.joint !== 'tf' || c.type === 'gondola') return out; const K = c.type === 'bracket' || c.type === 'frame', ex = K ? 0.06 : 0.1, mx = c.ledL, G = new Map(), memo = new Map();
    members.forEach((m, i) => { if (!m.dir || (rail ? !m.rail : K && m.type === 'transom')) return; const X = m.dir === 'x', k = [m.dir, m.j, X ? m.k : m.i].join(); G.has(k) || G.set(k, []); G.get(k).push([X ? m.i : m.k, i, m]); });
    const solve = (p, idx, used, first) => { // cheapest chain of cuts, dynamic programming
      const n = p.length - 1, S = p[0] - ex, T = p[n] + ex, C = []; for (let b = 0; b < n; b++) { const L = p[b + 1] - p[b], q = L / (c.nInt + 1); let d = 0.3; if (c.nInt && Math.abs(d - q) < 0.13 && q - 0.135 >= 0.17) d = q - 0.135; const base = (n > 2 && (b === 0 || b === n - 1) ? 10 : 0) + (used.has(idx + b) ? 100 : 0); if (L > 2 * d + 0.2) C.push([p[b] + d, b, base + 1], [p[b + 1] - d, b, base + 1]); C.push([(p[b] + p[b + 1]) / 2, b, base + 4]); }
      C.sort((a, b) => a[0] - b[0]); C.push([T, -1, 0]); const cost = C.map(() => 1e9), from = C.map(() => -1);
      C.forEach((q, i) => { if (q[0] - S <= mx + 1e-9 && (first == null || i === first || i === C.length - 1)) cost[i] = q[2]; for (let j = 0; j < i; j++) if (q[0] - C[j][0] <= mx + 1e-9 && q[0] - C[j][0] >= 0.5 && cost[j] + q[2] < cost[i]) { cost[i] = cost[j] + q[2]; from[i] = j; } });
      const r = []; for (let i = from[C.length - 1]; i >= 0; i = from[i]) r.unshift(C[i]); return { cost: cost[C.length - 1], r, n: C.length - 1 }; };
    const two = (p, idx) => { const key = p.map(v => v.toFixed(3)).join() + '|' + idx; if (memo.has(key)) return memo.get(key); let best = null; const n = solve(p, idx, new Set()).n; for (const f of [null, ...Array(n).keys()]) { const A = solve(p, idx, new Set(), f); if (A.cost > 1e8) continue; const B = solve(p, idx, new Set(A.r.map(q => idx + q[1]))); if (!best || A.cost + B.cost < best.s) best = { s: A.cost + B.cost, of: [A.r, B.r] }; } best ??= { of: [[], []] }; memo.set(key, best); return best; };
    const bays = new Map();
    for (const [k, l] of G) { l.sort((a, b) => a[0] - b[0]); const [dir, j, ln] = k.split(','), X = dir === 'x', v = n => X ? nodes[n].x : nodes[n].z; let s = 0;
      for (let e = 1; e <= l.length; e++) if (e === l.length || l[e][0] !== l[e - 1][0] + 1 || (c.curve && c.type === 'tied' && X)) { const t = l.slice(s, e), p = [v(t[0][2].a), ...t.map(q => v(q[2].b))], long = p[p.length - 1] - p[0] + 2 * ex > mx + 1e-9 && t.length > 1, P = long ? two(p, t[0][0]).of : [[], []], base = nodes[t[0][2].a]; s = e;
          const lev = rail ? [[+j + 1, 1], [+j, 0.5]] : +j === 1 && c.type !== 'hang' && c.type !== 'bracket' ? [[1, 0], [0, 1]] : [[+j, 0]]; // the foot tie is another line below the first level
          for (const [lv, ft] of lev) { const foot = rail ? 0 : ft; const r = P[(Math.floor(lv) + +ln) % 2], u = new Set(r.map(q => t[0][0] + q[1])); if (!rail) bays.set([dir, lv, ln, t[0][0]].join(), [dir, lv, +ln, u]); if (t.length > 2 && r.some(q => q[1] === 0 || q[1] === t.length - 1)) out.end++;
            out.runs.push({ dir, j: +j, ln: +ln, foot, type: t[0][2].type, s0: p[0] - ex, s1: p[p.length - 1] + ex, y: foot ? 0.15 : base.y + (rail ? c.hRail * ft : 0), h: rail ? ft : 0, o: X ? base.z : base.x, sg: t[0][2].s, ...(c.curve && c.type === 'tied' && X ? { L: t[0][2].L + 2 * ex, i: t[0][0] } : {}), cuts: r.map(q => ({ s: q[0], m: t[q[1]][1], x: q[0] - p[q[1]], b: t[0][0] + q[1] })) }); } } }
    const L = [...bays.values()]; for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) if (L[a][0] === L[b][0] && Math.abs(L[a][1] - L[b][1]) + Math.abs(L[a][2] - L[b][2]) === 1) for (const v of L[a][3]) if (L[b][3].has(v)) out.same++;
    return out; }

  function build(cfg) {
    const c = { ...DEFAULTS, ...cfg }, hang = c.type === 'hang', brk = c.type === 'bracket', frm = c.type === 'frame', gon = c.type === 'gondola', air = hang || brk || gon, wire = gon || (hang && c.hanger === 'wire');
    if (gon) { c.lifts = 2; c.decks = [1]; c.nInt = 0; c.lift = c.hRail; c.braceEvery = 1; c.planEvery = 0; c.gCant = Math.min(c.gCant, Math.floor((c.nx - 1) / 2)); } if (wire) c.clad = 'none';
    if (brk || frm) c.nInt = 0; if (brk) c.clad = 'none'; // planks span bracket to bracket / frame to frame
    const seq = (n, L) => Array.from({ length: n + 1 }, (_, i) => i * L);
    let xs, zs;
    if (c.type === 'ring') {
      const mk = L => { const n = Math.max(1, Math.ceil(L / c.bay - 1e-9)), a = L / n; return [0, ...Array.from({ length: n + 1 }, (_, i) => c.width + i * a), 2 * c.width + L]; };
      xs = mk(c.eqX + 0.6); zs = mk(c.eqZ + 0.6);
    } else if (c.type === 'tower') { xs = [0, c.bay]; zs = [0, c.width]; }
    else if (c.type === 'birdcage' || c.type === 'shore' || hang) { xs = seq(c.nx, c.bay); zs = seq(c.nz, c.bayZ); }
    else { xs = seq(c.nx, c.bay); zs = [0, c.width]; }
    const nx = xs.length - 1, nz = zs.length - 1;
    const ys = [0]; for (let j = 1; j <= c.lifts; j++) ys.push(j === 1 ? (air ? c.elev : c.lift1) : ys[j - 1] + c.lift);
    if (hang) ys.push(ys[c.lifts] + c.hangL); // suspension level
    if (gon) ys.push(ys[2] + 0.6, Math.max(c.roofH, ys[2] + 1.6)); // hoist bracket, suspension beam
    const dr = c.ropeD / 1000, rope = { D: dr, A: 0.4 * dr * dr * 100 / 210, I: 1e-12, J: 1e-12, W: 1e-9, Wpl: 1e-9, i: 1e-3, g: 0.38 * dr * dr * 98.1 }; // steel area 0.4d², E 100 GPa
    const S0 = section(c.od, c.t), acc = frm ? section(48.3, c.accT) : S0, xbr = frm ? section(21.7, 2) : S0; let bar = S0;
    if (frm) { const r = Math.max(1, (c.std === 'dpt' ? 2 : 1.5 * c.gM) * c.frameP * c.width / 4 / (c.fy * 1000) / S0.Wpl); bar = { ...S0, I: S0.I * r, W: S0.W * r, Wpl: S0.Wpl * r, g: S0.g * r }; } // top bar + inner bar act together: strength from table ค1
    const cell = (i, k) => i >= 0 && k >= 0 && i < nx && k < nz && !(c.type === 'ring' && i > 0 && i < nx - 1 && k > 0 && k < nz - 1);
    const has = (i, k) => cell(i, k) || cell(i - 1, k) || cell(i, k - 1) || cell(i - 1, k - 1);
    const curve = c.type === 'tied' && c.curve ? c.curve : 0, Rm = Math.max(Math.abs(curve), Math.abs(curve + c.width)), th = curve ? 2 * Math.asin(Math.min(1, c.bay / 2 / Rm)) * Math.sign(curve) : 0;
    const real = (i, z) => { const a = (i - nx / 2) * th, r = curve + z; return { wx: xs[nx] / 2 + r * Math.sin(a), wz: r * Math.cos(a) - curve }; }; // curve > 0: round the outside, < 0: inside
    const nodes = [], idx = {}, members = [], rem = new Set(c.removed), removed = [];
    for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) if (has(i, k)) for (let j = air ? 1 : 0; j <= c.lifts + (hang ? 1 : 0); j++) {
      idx[i + ',' + j + ',' + k] = nodes.length; nodes.push({ i, j, k, x: xs[i], y: ys[j], z: zs[k], ...(curve ? real(i, zs[k]) : {}) }); if (gon) continue; if (hang ? j > c.lifts : brk ? k === 0 : !j) nodes[nodes.length - 1].sup = true;
    }
    if (brk) for (let i = 0; i <= nx; i++) for (let j = 1; j <= c.lifts; j++) { idx['b' + i + ',' + j] = nodes.length; nodes.push({ i, j, k: 0, x: xs[i], y: ys[j] - c.brD, z: 0, low: true }); }
    const stn = gon ? [c.gCant, nx - c.gCant] : [];
    for (const i of stn) for (const j of [3, 4]) { idx['h' + i + ',' + j] = nodes.length; nodes.push({ i, j, k: 0, x: xs[i], y: ys[j], z: c.width / 2, mid: true, sup: j === 4 }); }
    const N = (i, j, k) => idx[i + ',' + j + ',' + k];
    const add = (type, id, a, b, o) => {
      const p = nodes[a], q = nodes[b], m = { type, id, a, b, L: curve ? Math.hypot(p.wx - q.wx, p.y - q.y, p.wz - q.wz) : Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), ...o };
      if (frm) m.s = type === 'standard' ? S0 : type === 'transom' ? bar : type === 'brace' ? xbr : acc;
      if (type === 'wire') m.s = rope;
      if (rem.has(id)) removed.push(m); else members.push(m);
    };
    const Bx = every(nx, c.braceEvery), Bz = every(nz, c.braceEvery);
    const Lz = every(nx + 1, c.type === 'tied' ? c.zBraceEvery : c.braceEvery), Lx = every(nz + 1, c.braceEvery);
    if (c.type === 'tied') Lx.delete(0);
    for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) if (has(i, k) && !brk) for (let j = air ? 1 : 0; j < c.lifts + (hang && !wire ? 1 : 0); j++) add('standard', `S${i}.${j}.${k}`, N(i, j, k), N(i, j + 1, k), { i, j, k });
    const acw = way(c, ys, xs, zs, nx, nz, cell, (i, k) => c.planEvery > 0 && (Bx.has(i) || (nz > 1 && Bz.has(k))), air), rest = new Set(acw ? acw.land : []);
    const tube = j => rest.has(j) || !frm || j === 1 || j === c.lifts || c.decks.includes(j) || (c.tieV > 0 && j % c.tieV === 0);
    if (brk) for (let i = 0; i <= nx; i++) for (let j = 1; j <= c.lifts; j++) { const b = idx['b' + i + ',' + j]; add('standard', `S${i}.${j}.0`, b, N(i, j, 0), { i, j, k: 0 }); add('brace', `BZ${i}.${j}.0`, b, N(i, j, 1), { i, j, k: 0 }); }
    if (frm) for (let j = 1; j <= c.lifts; j++) for (let i = 0; i < nx; i++) for (let k = 0; k <= 1; k++) { add('brace', `BX${i}.${j}.${k}`, N(i, j - 1, k), N(i + 1, j, k), { i, j, k, half: true }); add('brace', `BY${i}.${j}.${k}`, N(i + 1, j - 1, k), N(i, j, k), { i, j, k, half: true }); }
    if (gon) for (const i of stn) { for (let k = 0; k <= 1; k++) add('standard', `S${i}.2.${k}`, N(i, 2, k), idx['h' + i + ',3'], { i, j: 2, k, st: true }); add('wire', `W${i}.3.0`, idx['h' + i + ',3'], idx['h' + i + ',4'], { i, j: 3, k: 0, st: true }); }
    if (hang && wire) for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) add('wire', `W${i}.${c.lifts}.${k}`, N(i, c.lifts, k), N(i, c.lifts + 1, k), { i, j: c.lifts, k });
    if (hang && !wire) { const j = c.lifts + 1; for (let k = 0; k <= nz; k++) for (let i = 0; i < nx; i++) if (Lx.has(k) && Bx.has(i)) { const f = (i + j) % 2; add('brace', `BX${i}.${j}.${k}`, N(i + f, j - 1, k), N(i + 1 - f, j, k), { i, j, k }); } for (let i = 0; i <= nx; i++) for (let k = 0; k < nz; k++) if (Lz.has(i) && Bz.has(k)) { const f = (k + j) % 2; add('brace', `BZ${i}.${j}.${k}`, N(i, j - 1, k + f), N(i, j, k + 1 - f), { i, j, k }); } }
    for (let j = 1; j <= c.lifts; j++) {
      for (let k = 0; k <= nz; k++) for (let i = 0; i < nx; i++) {
        const p = cell(i, k), q = cell(i, k - 1); if ((!p && !q) || (brk && !k) || !tube(j)) continue;
        add('ledger', `L${i}.${j}.${k}`, N(i, j, k), N(i + 1, j, k), { i, j, k, dir: 'x', edge: p !== q, face: p ? -1 : 1 });
        if (!brk && !frm && !(air && j === 1) && Lx.has(k) && Bx.has(i)) { const f = (i + j) % 2; add('brace', `BX${i}.${j}.${k}`, N(i + f, j - 1, k), N(i + 1 - f, j, k), { i, j, k }); }
      }
      for (let i = 0; i <= nx; i++) for (let k = 0; k < nz; k++) {
        const p = cell(i, k), q = cell(i - 1, k); if ((!p && !q) || (gon && j === 2 && i && i < nx)) continue;
        add('transom', `T${i}.${j}.${k}`, N(i, j, k), N(i, j, k + 1), { i, j, k, dir: 'z', edge: p !== q, face: p ? -1 : 1 });
        if (!brk && !frm && !gon && !(hang && j === 1) && Lz.has(i) && Bz.has(k)) { const f = (k + j) % 2; add('brace', `BZ${i}.${j}.${k}`, N(i, j - 1, k + f), N(i, j, k + 1 - f), { i, j, k }); }
      }
      if (c.planEvery > 0 && (j % c.planEvery === 0 || j === c.lifts)) for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++)
        if (cell(i, k) && (Bx.has(i) || (nz > 1 && Bz.has(k)))) { const f = (i + k) % 2; add('plan', `P${i}.${j}.${k}`, N(i + f, j, k), N(i + 1 - f, j, k + 1), { i, j, k }); }
    }
    /* tubes placed by hand: "i.j.k+cm-i.j.k+cm", both ends on a standard at any height. The kind follows from the direction,
       and the tube is coupled to every standard that it passes, so that standard gets a node there */
    const skip = []; if (!gon) (c.added || []).forEach((t, n) => {
      const pt = s => { const [q, h] = s.split('+'), [i, j, k] = q.split('.').map(Number), y = ys[j] + (h ? +h / 100 : 0); return i <= nx && k <= nz && has(i, k) && j < ys.length && y >= ys[air ? 1 : 0] - 1e-6 && y <= ys[ys.length - 1] + 1e-6 && !(h && (ys[j + 1] === undefined || y > ys[j + 1] - 0.05)) ? { i, k, y } : null; };
      const no = why => skip.push({ n, why }), [P, Q] = t.split('-').map(pt); if (!P || !Q) return no('gone');
      const std = (i, k, y) => members.findIndex(m => m.type === 'standard' && m.i === i && m.k === k && nodes[m.a].y < y - 0.02 && nodes[m.b].y > y + 0.02), col = (i, k, y) => nodes.findIndex((p, q) => p.i === i && p.k === k && !p.low && !p.mid && Math.abs(p.y - y) < 0.03 && (wire || brk || members.some(m => m.type === 'standard' && (m.a === q || m.b === q)))), on = q => col(q.i, q.k, q.y) >= 0 || std(q.i, q.k, q.y) >= 0;
      if (!on(P) || !on(Q)) return no('gone'); if (P.i === Q.i && P.k === Q.k) return no('same'); const [A, B] = P.i < Q.i || (P.i === Q.i && P.k < Q.k) ? [P, Q] : [Q, P], flat = Math.abs(A.y - B.y) < 0.003, type = !flat ? 'brace' : A.k === B.k ? 'ledger' : A.i === B.i ? 'transom' : 'plan', beam = type === 'ledger' || type === 'transom', dx = xs[B.i] - xs[A.i], dz = zs[B.k] - zs[A.k], tl = Math.hypot(dx, B.y - A.y, dz);
      if (type === 'transom' && (brk || frm)) return no('kit'); if (!beam && tl > c.ledL + 1e-6) return no('long'); if (!beam && curve && B.i - A.i > 1) return no('curve');
      const hit = [A]; for (let i = A.i; i <= B.i; i++) for (let k = Math.min(A.k, B.k); k <= Math.max(A.k, B.k); k++) { if (!has(i, k) || (i === A.i && k === A.k) || (i === B.i && k === B.k)) continue; const u = ((xs[i] - xs[A.i]) * dx + (zs[k] - zs[A.k]) * dz) / (dx * dx + dz * dz), q = { i, k, y: A.y + (B.y - A.y) * u }; if (Math.hypot(xs[A.i] + dx * u - xs[i], zs[A.k] + dz * u - zs[k]) < 0.002 && on(q) && (beam || c.joint === 'tf' || col(i, k, q.y) >= 0)) hit.push(q); }
      hit.push(B); hit.sort((a, b) => (a.i - b.i) || (a.k - b.k)); if (A.k > B.k) hit.sort((a, b) => (a.i - b.i) || (b.k - a.k));
      const node = q => { let e = col(q.i, q.k, q.y); if (e >= 0) return e; const s = std(q.i, q.k, q.y), m = members[s], a = nodes[m.a], b = nodes[m.b], fr = (q.y - ys[Math.floor(a.j)]) / (ys[Math.floor(a.j) + 1] - ys[Math.floor(a.j)]); e = nodes.length; nodes.push({ i: q.i, j: Math.floor(a.j) + fr, k: q.k, x: a.x, y: q.y, z: a.z, h: true, ...(curve ? { wx: a.wx, wz: a.wz } : {}) }); const Lb = m.Lb || m.L; members.splice(s, 1, { ...m, b: e, L: q.y - a.y, Lb }, { ...m, a: e, L: b.y - q.y, Lb }); return e; }; // Lb: a tube holds the standard in its own direction only, so its buckling length stays the full lift
      const N0 = hit.map(node), dup = (a, b) => members.some(m => (m.a === a && m.b === b || m.a === b && m.b === a) && !m.half), id = 'A' + (n + 1), dir = type === 'ledger' ? 'x' : type === 'transom' ? 'z' : undefined; let part = 0; const mine = [];
      for (let q = 1; q < N0.length; q++) { const a = N0[q - 1], b = N0[q]; if (dup(a, b)) continue; const p = nodes[a], r = nodes[b]; part++; add(type, id + '.' + part, a, b, { i: Math.min(p.i, r.i), j: flat ? p.j : Math.ceil(Math.max(p.j, r.j) - 1e-9), k: Math.min(p.k, r.k), ...(dir ? { dir } : {}), add: n + 1, part, tl }); const m = members[members.length - 1]; if (frm) m.s = acc; mine.push(m); }
      if (!part) return no('dup'); mine[0].first = true; mine[mine.length - 1].last = true; });
    { const seen = new Map(); for (const m of members) if (m.type === 'standard' && m.Lb) { const k = seen.get(m.id) || 0; seen.set(m.id, k + 1); m.base = m.id; m.part = k + 1; } for (const m of members) if (m.part > 1 && m.base) m.id += '/' + m.part; }
    // sides that face the building / equipment have no guardrail and no cladding
    for (const m of members.concat(removed)) if (m.edge) m.inner = c.type === 'tied' || (frm && c.tieV > 0) ? m.dir === 'x' && m.k === 0
      : c.type === 'ring' ? (m.dir === 'x' ? m.k > 0 && m.k < nz : m.i > 0 && m.i < nx) : false;
    // ties
    const ties = [], flip = new Set(c.tieFlip);
    if (c.type === 'tied' || c.type === 'ring' || c.type === 'shore' || frm) for (let n = 0; n < nodes.length; n++) {
      const p = nodes[n]; if (!p.j || p.h) continue;
      let dir = null, pos = 0, last = 0;
      if (c.type !== 'ring') { if (p.k === 0) { dir = 'z'; pos = p.i; last = nx; } }
      else if ((p.k === 1 || p.k === nz - 1) && p.i > 0 && p.i < nx) { dir = 'z'; pos = p.i - 1; last = nx - 2; }
      else if ((p.i === 1 || p.i === nx - 1) && p.k > 0 && p.k < nz) { dir = 'x'; pos = p.k - 1; last = nz - 2; }
      if (!dir) continue;
      let on = false;
      if (c.tieV > 0) {
        const lv = p.j % c.tieV === 0 || p.j === c.lifts, r = Math.ceil(p.j / c.tieV);
        on = lv && ((pos + (c.stagger && r % 2 ? Math.floor(c.tieH / 2) : 0)) % c.tieH === 0 || pos === 0 || pos === last);
      }
      if (p.y < c.tieLo - 1e-6 || p.y > c.tieHi + 1e-6) { if (c.type !== 'shore') continue; }
      if (flip.has(p.i + '.' + p.j + '.' + p.k)) on = !on;
      p.canTie = true;
      if (on) ties.push({ n, dir, both: c.tieX || !!curve });
    }
    if (wire) for (const [i, k] of gon ? stn.map(i => [i, 0]) : [[0, 0], [nx, 0], [0, nz], [nx, nz]]) for (const j of new Set([1, c.lifts])) ties.push({ n: N(i, j, k), dir: 'z', both: i === (gon ? stn[0] : 0) && (hang || j === 1), stay: true }); // wires give no side support
    const H = ys[c.lifts], decks = c.type === 'shore' ? [] : c.decks.filter(j => j >= 1 && j <= c.lifts).sort((a, b) => a - b);
    const cells = []; for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) if (cell(i, k)) {
      const alongZ = c.type === 'ring' && (i === 0 || i === nx - 1) && k > 0 && k < nz - 1;
      cells.push({ i, k, dx: xs[i + 1] - xs[i], dz: zs[k + 1] - zs[k], span: alongZ ? 'z' : 'x' });
    }
    for (const m of members) if (m.dir) { m.lr = rest.has(m.j) && !(m.edge && m.inner) && (m.dir === 'x' ? m.i === acw.i && (m.k === acw.k || m.k === acw.k + 1) : m.k === acw.k && (m.i === acw.i || m.i === acw.i + 1)); if (acw && rest.has(m.j) && (m.dir === 'x' ? m.i === acw.i && (m.k === acw.k || m.k === acw.k + 1) : m.k === acw.k && (m.i === acw.i || m.i === acw.i + 1))) m.pl = true; m.rail = m.lr || (m.edge && !m.inner && decks.includes(m.j)); }
    const wc = acw && cells.find(e => e.i === acw.i && e.k === acw.k), plats = decks.flatMap(j => cells.map(e => ({ j, e }))).concat(acw ? acw.land.map(j => ({ j, e: wc, land: true })) : []); // every planked bay
    return { c, curve, th, way: acw, plats, cuts: legCuts(c, ys, H, decks), bcuts: beamCuts(c, nodes, members), rcuts: beamCuts(c, nodes, members, true), nodes, members, removed, skip, ties, xs, ys, zs, nx, nz, H, decks, cells, N, cell, sec: S0, acc, bar, air, wire, stn, y0: air ? Math.max(0, c.elev - (brk ? c.brD : 0) - 0.4) : 0 };
  }

  /* ---------- basic load cases: per member lists of global UDLs [wx,wy,wz] and point loads, plus nodal loads ---------- */
  function loads(M) {
    const { c, members, nodes, sec, acc, decks, cells, H } = M, k = live(c), cases = {};
    const byId = new Map(members.map((m, i) => [m.id, i]));
    const mk = n => cases[n] = { u: new Map(), p: [], n: [], tot: [0, 0, 0] };
    const udl = (L, m, w) => { if (m == null) return; const o = L.u.get(m) || [0, 0, 0]; for (let d = 0; d < 3; d++) { o[d] += w[d]; L.tot[d] += w[d] * members[m].L; } L.u.set(m, o); };
    const pt = (L, m, a, F) => { if (m == null) return; L.p.push([m, a, F]); L.tot[1] += F[1]; };
    const nod = (L, n, F) => { L.n.push([n, F]); for (let d = 0; d < 3; d++) L.tot[d] += F[d]; };
    const deckLoad = (L, j, q, wt, at = cells) => {
      for (const e of at) {
        const X = e.span === 'x', span = X ? e.dx : e.dz, wid = X ? e.dz : e.dx, s = span / (c.nInt + 1), w = -q * s / 2;
        const bear = X ? [`T${e.i}.${j}.${e.k}`, `T${e.i + 1}.${j}.${e.k}`] : [`L${e.i}.${j}.${e.k}`, `L${e.i}.${j}.${e.k + 1}`];
        const carry = X ? [`L${e.i}.${j}.${e.k}`, `L${e.i}.${j}.${e.k + 1}`] : [`T${e.i}.${j}.${e.k}`, `T${e.i + 1}.${j}.${e.k}`];
        bear.forEach(id => udl(L, byId.get(id), [0, w, 0]));
        for (let r = 1; r <= c.nInt; r++) carry.forEach(id => pt(L, byId.get(id), M.curve ? r / (c.nInt + 1) * (members[byId.get(id)]?.L || 0) : r * s, [0, -(q * s * wid / 2 + (wt ? sec.g * 1.1 * wid / 2 : 0)), 0]));
      }
    };
    const part = (L, name, fn) => { const y = L.tot[1]; fn(); if (L.tot[1] !== y) (L.parts ??= []).push([name, L.tot[1] - y]); }; // subtotals for the detailed report
    const G = mk('G');
    part(G, 'self', () => members.forEach((m, i) => udl(G, i, [0, -(m.s || sec).g * 1.1, 0]))); // +10% couplers and laps
    part(G, 'deck', () => decks.forEach(j => deckLoad(G, j, c.gDeck, true)));
    part(G, 'way', () => { if (M.way) { const w = M.way, e = [cells.find(q => q.i === w.i && q.k === w.k)]; w.land.forEach(j => deckLoad(G, j, c.gDeck, true, e));
      for (const f of w.fl) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) nod(G, M.N(w.i + a, f.b, w.k + b), [0, -(w.type === 'cat' ? 0.2 : 0.1) * (f.h + 1) / 4, 0]); } }); // ladder, with cage if vertical
    const isDeck = new Set(decks);
    part(G, 'rail', () => members.forEach((m, i) => { if (m.rail) udl(G, i, [0, -((c.type === 'gondola' ? 0 : 2 * acc.g) + 0.05), 0]); }));
    part(G, 'hoist', () => { for (const i of M.stn) nod(G, nodes.findIndex(p => p.mid && p.i === i && p.j === 3), [0, -c.hoistW, 0]); });
    const Q = mk('Q'), O = mk('O'), top = decks[decks.length - 1];
    if (c.type === 'shore') { // concrete, forms and construction load go straight into the standard heads
      const C = mk('C'), trib = new Map(), area = cells.reduce((a, e) => a + e.dx * e.dz, 0);
      for (const e of cells) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const n = M.N(e.i + a, c.lifts, e.k + b); trib.set(n, (trib.get(n) || 0) + e.dx * e.dz / 4); }
      for (const [n, A] of trib) { nod(C, n, [0, -(c.slab * CONC + c.gForm) * A, 0]); nod(Q, n, [0, -c.qCon * A, 0]); }
      const h = -0.05 * (G.tot[1] + C.tot[1] + Q.tot[1]) / area; // 5.2.2(6): at least 5% of the vertical load
      for (const d of ['x', 'z']) { const L = mk('N' + d); for (const [n, A] of trib) nod(L, n, d === 'x' ? [h * A, 0, 0] : [0, 0, h * A]); }
      M.tribMax = Math.max(...trib.values());
    } else if (top && c.std === 'dpt') { decks.slice(-c.nLoad).forEach(j => { part(Q, j, () => deckLoad(Q, j, k.q)); part(O, j, () => deckLoad(O, j, k.q * k.out)); }); }
    else if (top) { part(Q, top, () => deckLoad(Q, top, k.q)); if (decks.length > 1) part(Q, decks[decks.length - 2], () => deckLoad(Q, decks[decks.length - 2], k.q * 0.5)); if (k.out) part(O, top, () => deckLoad(O, top, k.q * k.out)); }

    if (M.way && M.way.land.length) { const w = M.way, e = [cells.find(q => q.i === w.i && q.k === w.k)], y1 = M.ys[w.land[w.land.length - 1]]; part(Q, 'land', () => w.land.forEach(j => { if (y1 - M.ys[j] <= 10) deckLoad(Q, j, c.std === 'dpt' ? 1.471 : 1, false, e); })); } // landings: EN 12811-1 6.2.4 within 10 m of height; 150 kgf/m2 in the Thai notice

    if (c.type === 'gondola') { // rated load crowded onto the left half: worst hoist
      const L = mk('QL'), n = Math.max(1, Math.floor(M.nx / 2)), q = c.gRL / (n * c.bay * c.width) * c.bay / 2;
      for (let i = 0; i < n; i++) for (const t of [i, i + 1]) udl(L, byId.get(`T${t}.1.0`), [0, -q, 0]);
    }
    const face = { x: new Map(), z: new Map() }; // tributary width of the standards on the exposed faces
    if (M.curve) { for (const m of members) if (m.edge && !m.inner && m.j === 1) { // each panel by its projection on the wind direction
      const a = nodes[m.a], b = nodes[m.b], nx = Math.abs(b.z - a.z) / m.L, nz = Math.abs(b.x - a.x) / m.L;
      for (const n of [m.a, m.b]) { const p = nodes[n], key = p.i + '.' + p.k; face.x.set(key, (face.x.get(key) || 0) + m.L / 2 * nx); face.z.set(key, (face.z.get(key) || 0) + m.L / 2 * nz); }
    } } else for (const m of members) if (m.edge && !m.inner && m.j === 1) {
      const d = m.dir === 'x' ? 'z' : 'x'; if (m.face < 0 && !(d === 'x' && m.i === 0)) continue;
      for (const n of [m.a, m.b]) { const p = nodes[n], key = p.i + '.' + p.k; face[d].set(key, (face[d].get(key) || 0) + m.L / 2); }
    }
    if (!M.curve) for (const key of [...face.x.keys()]) if (+key.split('.')[0] !== 0) face.x.delete(key);
    const wind = (name, dir, q) => {
      const L = mk(name), D = dir === 'x' ? 0 : 2, v = (w) => { const o = [0, 0, 0]; o[D] = w; return o; };
      const cs = c.clad === 'none' ? c.cs : c.clad === 'net' ? c.cs : 1;
      const at = (y, F) => { const k = y.toFixed(2), o = (L.lv ??= {})[k] ??= [q(y), 0]; o[1] += F; }; // force by height, for the detailed report
      members.forEach((m, i) => {
        if (m.type === 'wire') return;
        const a = nodes[m.a], b = nodes[m.b], y = Math.max(a.y, b.y), e = Math.abs(D ? b.z - a.z : b.x - a.x) / m.L;
        if (c.clad === 'none') {
          let w = q(y) * c.cf * cs * (m.s || sec).D * Math.sqrt(Math.max(0, 1 - e * e)); if (w) at(y, w * m.L);
          if (m.rail && (M.curve || m.dir !== dir)) { const r = (M.curve ? Math.sqrt(Math.max(0, 1 - e * e)) : 1) * q(y + 1) * c.cf * cs * (0.15 + (c.type === 'gondola' ? 0 : 2 * acc.D)); w += r; at(y + 1, r * m.L); }
          if (w) udl(L, i, v(w));
        } else if (m.type === 'standard') {
          const key = m.i + '.' + m.k, w = (face[dir].get(key) || 0) * c.cf + (dir === 'x' ? (face.z.get(key) || 0) * (c.clad === 'net' ? 0.3 : 0.1) : 0);
          if (w) { udl(L, i, v(q(y) * cs * w)); at(y, q(y) * cs * w * m.L); }
        }
      });
      for (let n = 0; n < nodes.length; n++) { // 1 m of standard / cladding above the top lift
        const p = nodes[n]; if (M.air || p.j !== c.lifts || !isDeck.has(p.j)) continue;
        const key = p.i + '.' + p.k, w = c.clad === 'none' ? sec.D : face[dir].get(key) || 0;
        if (w) { nod(L, n, v(q(H + 1) * c.cf * cs * w)); at(H + 1, q(H + 1) * c.cf * cs * w); }
      }
      L.cs = cs;
    };
    for (const d of ['x', 'z']) { wind('W' + d, d, () => c.qWork); wind('M' + d, d, c.type === 'gondola' ? () => c.qWork : y => qp(c, y)); }
    if (c.type !== 'shore') for (const d of ['x', 'z']) { // notional horizontal working load
      const L = mk('N' + d);
      if (top) for (const e of cells) {
        const F = Math.max(0.025 * k.q * e.dx * e.dz, 0.3) / 4;
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) nod(L, M.N(e.i + a, top, e.k + b), d === 'x' ? [F, 0, 0] : [0, 0, F]);
      }
    }
    return cases;
  }

  const lat = [['W', 'z', 1, 'ลมทำงาน +Z'], ['W', 'z', -1, 'ลมทำงาน −Z'], ['W', 'x', 1, 'ลมทำงาน +X'], ['W', 'x', -1, 'ลมทำงาน −X'], ['N', 'z', 1, 'แรงสมมุติ Z'], ['N', 'x', 1, 'แรงสมมุติ X']];
  const combos = c => { // k = factor that turns the results back into service values
    const g = c.std === 'dpt' ? 2 : c._fs || 1.5, t = g.toFixed(1), C = c.type === 'shore' ? { C: g } : {}, cn = C.C ? ` + ${t}คอนกรีต` : '', W = [['z', 1], ['z', -1], ['x', 1], ['x', -1]], out = [];
    for (const [w, d, s, n] of lat) out.push({ g: 'S', k: g, name: `${t}G${cn} + ${t}Q + ${t} ${C.C && w === 'N' ? 'แรงราบ 5% ' + d.toUpperCase() : n}`, f: { G: g, ...C, Q: g, [w + d]: g * s }, d, s });
    if (c.type === 'gondola') for (const [d, s] of W) out.push({ g: 'S', k: g, name: `${t}G + ${t}Q รวมครึ่งซ้าย + ${t} ลมทำงาน ${s > 0 ? '+' : '−'}${d.toUpperCase()}`, f: { G: g, QL: g, ['W' + d]: g * s }, d, s });
    const mx = c.type === 'gondola' ? 'ลมขณะใช้งาน' : 'ลมสูงสุด';
    for (const [d, s] of W) out.push({ g: 'O', k: g, name: `${t}G${cn || ` + ${t}Qout`} + ${t} ${mx} ${s > 0 ? '+' : '−'}${d.toUpperCase()}`, f: { G: g, ...C, O: g, ['M' + d]: g * s }, d, s });
    for (const [d, s] of W) out.push({ g: 'U', k: c._fs || 1.5, name: `0.9G + 1.5 ${mx} ${s > 0 ? '+' : '−'}${d.toUpperCase()} (ยกตัว)`, f: { G: 0.9, ['M' + d]: (c._fs || 1.5) * s }, d, s });
    return out;
  };

  /* ---------- element matrices ---------- */
  function element(p, q, s, kj) { // kj: end rotational spring (Infinity = rigid)
    const L = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), X = [(q.x - p.x) / L, (q.y - p.y) / L, (q.z - p.z) / L];
    let Z; if (Math.abs(X[1]) > 0.999) Z = [0, 0, 1]; else { const h = Math.hypot(X[0], X[2]); Z = [-X[2] / h, 0, X[0] / h]; }
    const Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]], R = [X, Y, Z];
    const K = new Float64Array(144), S = new Float64Array(144), st = (M, a, b, v) => { M[a * 12 + b] += v; if (a !== b) M[b * 12 + a] += v; };
    const ax = (a, v) => { st(K, a, a, v); st(K, a + 6, a + 6, v); st(K, a, a + 6, -v); };
    ax(0, E * s.A / L); ax(3, Gs * s.J / L);
    const bend = (M, v, r, sg, a, b, c1, d) => { // v: translation dof, r: rotation dof
      st(M, v, v, a); st(M, v + 6, v + 6, a); st(M, v, v + 6, -a);
      st(M, v, r, sg * b); st(M, v, r + 6, sg * b); st(M, v + 6, r, -sg * b); st(M, v + 6, r + 6, -sg * b);
      st(M, r, r, c1); st(M, r + 6, r + 6, c1); st(M, r, r + 6, d);
    };
    const e = E * s.I;
    for (const [v, r, sg] of [[1, 5, 1], [2, 4, -1]]) {
      bend(K, v, r, sg, 12 * e / L ** 3, 6 * e / L ** 2, 4 * e / L, 2 * e / L);
      bend(S, v, r, sg, 1.2 / L, 0.1, 2 * L / 15, -L / 30); // unit tension
    }
    // recovery matrix T: element end dofs from node dofs, end springs condensed
    const T = new Float64Array(144); for (let i = 0; i < 12; i++) T[i * 13] = 1;
    let Ai = null; const rel = [4, 5, 10, 11];
    if (kj !== Infinity) {
      const A = rel.map(a => rel.map(b => K[a * 12 + b] + (a === b ? kj : 0)));
      Ai = inv(A);
      rel.forEach((a, ia) => { for (let b = 0; b < 12; b++) { let v = 0; for (let r = 0; r < 4; r++) v += Ai[ia][r] * (rel.includes(b) ? (rel[r] === b ? kj : 0) : -K[rel[r] * 12 + b]); T[a * 12 + b] = v; } });
    }
    const cong = M => { const B = new Float64Array(144), C = new Float64Array(144); for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { let v = 0; for (let k = 0; k < 12; k++) v += M[i * 12 + k] * T[k * 12 + j]; B[i * 12 + j] = v; } for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { let v = 0; for (let k = 0; k < 12; k++) v += T[k * 12 + i] * B[k * 12 + j]; C[i * 12 + j] = v; } return C; };
    const kc = cong(K), sc = cong(S);
    if (Ai) for (const a of rel) for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) kc[i * 12 + j] += kj * (T[a * 12 + i] - (a === i)) * (T[a * 12 + j] - (a === j));
    const glob = M => { const B = new Float64Array(144), C = new Float64Array(144); for (let i = 0; i < 12; i++) for (let b = 0; b < 4; b++) for (let j = 0; j < 3; j++) B[i * 12 + b * 3 + j] = M[i * 12 + b * 3] * R[0][j] + M[i * 12 + b * 3 + 1] * R[1][j] + M[i * 12 + b * 3 + 2] * R[2][j]; for (let j = 0; j < 12; j++) for (let b = 0; b < 4; b++) for (let i = 0; i < 3; i++) C[(b * 3 + i) * 12 + j] = B[b * 36 + j] * R[0][i] + B[(b * 3 + 1) * 12 + j] * R[1][i] + B[(b * 3 + 2) * 12 + j] * R[2][i]; return C; };
    return { L, R, T, kc, sc, kg: glob(kc), sg: glob(sc) };
  }
  function inv(A) {
    const n = A.length, M = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
    for (let i = 0; i < n; i++) { let p = i; for (let r = i; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i]; for (let j = 0; j < 2 * n; j++) M[i][j] /= d; for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i]; for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[i][j]; } }
    return M.map(r => r.slice(n));
  }
  function equiv(e, udl, pts) { // consistent nodal loads (local, end releases included); udl and pts in local axes
    const f = new Float64Array(12), L = e.L;
    if (udl) { const [a, b, c] = udl; f[0] += a * L / 2; f[6] += a * L / 2; f[1] += b * L / 2; f[7] += b * L / 2; f[5] += b * L * L / 12; f[11] -= b * L * L / 12; f[2] += c * L / 2; f[8] += c * L / 2; f[4] -= c * L * L / 12; f[10] += c * L * L / 12; }
    for (const [x, P] of pts || []) { const s = x / L, n1 = 1 - 3 * s * s + 2 * s ** 3, n2 = x * (1 - s) ** 2, n3 = 1 - n1, n4 = x * s * (s - 1); f[0] += P[0] * (1 - s); f[6] += P[0] * s; f[1] += P[1] * n1; f[5] += P[1] * n2; f[7] += P[1] * n3; f[11] += P[1] * n4; f[2] += P[2] * n1; f[4] -= P[2] * n2; f[8] += P[2] * n3; f[10] -= P[2] * n4; }
    const o = new Float64Array(12); for (let i = 0; i < 12; i++) for (let k = 0; k < 12; k++) o[i] += e.T[k * 12 + i] * f[k];
    return o;
  }

  /* ---------- profile LDLt ---------- */
  function rcm(n, adj) {
    const deg = adj.map(a => a.length), seen = new Uint8Array(n), out = [];
    while (out.length < n) {
      let s = -1; for (let i = 0; i < n; i++) if (!seen[i] && (s < 0 || deg[i] < deg[s])) s = i;
      for (let r = 0; r < 2; r++) { const d = new Map([[s, 0]]), q = [s]; for (let h = 0; h < q.length; h++) for (const v of adj[q[h]]) if (!d.has(v)) { d.set(v, d.get(q[h]) + 1); q.push(v); } s = q[q.length - 1]; }
      seen[s] = 1; let h = out.length; out.push(s);
      for (; h < out.length; h++) for (const v of adj[out[h]].filter(v => !seen[v]).sort((a, b) => deg[a] - deg[b])) { seen[v] = 1; out.push(v); }
    }
    return out.reverse();
  }
  function factor(P, V) { // in place, returns {neg, bad}
    const { n, first, ptr } = P, D = new Float64Array(n), W = new Float64Array(n); let neg = 0, bad = -1;
    for (let i = 0; i < n; i++) {
      const fi = first[i], oi = ptr[i] - fi; const d0 = V[oi + i];
      for (let j = fi; j < i; j++) {
        const fj = first[j], oj = ptr[j] - fj, k0 = fi > fj ? fi : fj; let s = V[oi + j];
        for (let k = k0; k < j; k++) s -= W[k] * V[oj + k];
        W[j] = s;
      }
      let d = d0; for (let j = fi; j < i; j++) { const l = W[j] / D[j]; d -= l * W[j]; V[oi + j] = l; }
      if (Math.abs(d) < 1e-9 * Math.abs(d0) || d0 === 0) { if (bad < 0) bad = i; d = 1e30; }
      if (d < 0) neg++;
      D[i] = d; V[oi + i] = d;
    }
    return { neg, bad };
  }
  function solve(P, V, b) {
    const { n, first, ptr } = P;
    for (let i = 0; i < n; i++) { const o = ptr[i] - first[i]; let s = b[i]; for (let k = first[i]; k < i; k++) s -= V[o + k] * b[k]; b[i] = s; }
    for (let i = 0; i < n; i++) b[i] /= V[ptr[i] - first[i] + i];
    for (let i = n - 1; i >= 0; i--) { const o = ptr[i] - first[i], x = b[i]; if (x) for (let k = first[i]; k < i; k++) b[k] -= V[o + k] * x; }
    return b;
  }

  function frame(nodes, members, sec, fixed, kjOf, contOf, kj = 0) { // contOf: tube runs continuously past the standard (own rotations, joined by spring kj). // fixed: Set of global dof
    const cont = members.map(m => !!(contOf && contOf(m))), vn = nodes.map((_, i) => i), vk = {}, vd = [];
    const rot = (v, d) => vk[v + d] ??= (vd.push(d), vn.push(v) - 1);
    const ra = members.map((m, i) => cont[i] ? rot(m.a, m.dir) : m.a), rb = members.map((m, i) => cont[i] ? rot(m.b, m.dir) : m.b);
    const n = vn.length, nr = nodes.length, el = members.map(m => element(nodes[m.a], nodes[m.b], m.s || sec, kjOf(m)));
    const adj = Array.from({ length: n }, () => []); const link = (a, b) => { if (a !== b && !adj[a].includes(b)) { adj[a].push(b); adj[b].push(a); } };
    members.forEach((m, i) => { const s = [m.a, m.b, ra[i], rb[i]]; for (const a of s) for (const b of s) link(a, b); });
    const eq = new Int32Array(n * 6).fill(-1); let ne = 0;
    for (const v of rcm(n, adj)) for (let d = 0; d < 6; d++) if (v < nr ? !fixed.has(v * 6 + d) : d > 2 && d !== (vd[v - nr] === 'x' ? 3 : 5)) eq[v * 6 + d] = ne++;
    const first = Int32Array.from({ length: ne }, (_, i) => i);
    const map = members.map((m, i) => { const o = new Int32Array(12); for (let d = 0; d < 6; d++) { o[d] = eq[(d < 3 ? m.a : ra[i]) * 6 + d]; o[d + 6] = eq[(d < 3 ? m.b : rb[i]) * 6 + d]; } let mn = 1e9; for (const v of o) if (v >= 0 && v < mn) mn = v; for (const v of o) if (v >= 0 && mn < first[v]) first[v] = mn; return o; });
    const springs = []; if (kj > 0 && kj < Infinity) for (let v = nr; v < n; v++) for (let d = 3; d < 6; d++) { const a = eq[v * 6 + d], b = eq[vn[v] * 6 + d]; if (a >= 0) { springs.push([a, b]); if (b >= 0) { const hi = Math.max(a, b), lo = Math.min(a, b); if (lo < first[hi]) first[hi] = lo; } } }
    const ptr = new Int32Array(ne + 1); for (let i = 0; i < ne; i++) ptr[i + 1] = ptr[i] + i - first[i] + 1;
    const P = { n: ne, first, ptr };
    const assemble = N => { const V = new Float64Array(ptr[ne]); el.forEach((e, m) => { const o = map[m]; for (let i = 0; i < 12; i++) { const a = o[i]; if (a < 0) continue; for (let j = 0; j < 12; j++) { const b = o[j]; if (b < 0 || b > a) continue; V[ptr[a] - first[a] + b] += e.kg[i * 12 + j] + (N ? N[m] * e.sg[i * 12 + j] : 0); } } });
      for (const [a, b] of springs) { V[ptr[a] - first[a] + a] += kj; if (b >= 0) { const hi = Math.max(a, b), lo = Math.min(a, b); V[ptr[b] - first[b] + b] += kj; V[ptr[hi] - first[hi] + lo] -= kj; } }
      return V; };
    const geoMul = (N, x) => { const y = new Float64Array(ne); el.forEach((e, m) => { if (!N[m]) return; const o = map[m]; for (let i = 0; i < 12; i++) { if (o[i] < 0) continue; let s = 0; for (let j = 0; j < 12; j++) if (o[j] >= 0) s += e.sg[i * 12 + j] * x[o[j]]; y[o[i]] -= N[m] * s; } }); return y; };
    return { el, eq, map, vn, P, assemble, geoMul };
  }

  function buckling(F, V, N, W = {}) { // smallest positive load factor of K + a*Kg = 0, subspace iteration. W.X: shapes to start from, W.v: shape found
    const n = F.P.n, m = Math.min(6, n); let X = [], seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
    for (let j = 0; j < m; j++) X.push(W.X && j < m - 2 ? W.X[j].map(v => v + rnd() * 1e-3) : Float64Array.from({ length: n }, rnd));
    let last = 0; W.done = false;
    for (let it = 0; it < (W.its || 40); it++) {
      const B = X.map(x => F.geoMul(N, x)), Y = B.map(b => solve(F.P, V, b.slice()));
      const dot = (a, b) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };
      const A = Y.map((y, i) => B.map(b => dot(y, b))), C = Y.map(y => F.geoMul(N, y)), G = Y.map(y => C.map(c => dot(y, c)));
      for (let i = 0; i < m; i++) for (let j = 0; j < i; j++) { A[i][j] = A[j][i] = (A[i][j] + A[j][i]) / 2; G[i][j] = G[j][i] = (G[i][j] + G[j][i]) / 2; }
      const L = A.map(r => r.map(() => 0)); for (let i = 0; i < m; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-300)) : s / L[j][j]; }
      const Li = inv(L), H = Li.map(r => Li.map(q => { let s = 0; for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) s += r[a] * G[a][b] * q[b]; return s; }));
      const U = Li.map((_, i) => Li.map((_, j) => +(i === j)));
      for (let sw = 0; sw < 30; sw++) { let off = 0; for (let p = 0; p < m; p++) for (let q = p + 1; q < m; q++) { off += H[p][q] ** 2; if (Math.abs(H[p][q]) < 1e-300) continue; const th = (H[q][q] - H[p][p]) / (2 * H[p][q]), t = (th < 0 ? -1 : 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c; for (let k = 0; k < m; k++) { const a = H[k][p], b = H[k][q]; H[k][p] = c * a - s * b; H[k][q] = s * a + c * b; } for (let k = 0; k < m; k++) { const a = H[p][k], b = H[q][k]; H[p][k] = c * a - s * b; H[q][k] = s * a + c * b; const u = U[k][p], v = U[k][q]; U[k][p] = c * u - s * v; U[k][q] = s * u + c * v; } } if (off < 1e-24) break; }
      const mu = Math.max(...H.map((r, i) => r[i]));
      X = U.map((_, j) => { const o = new Float64Array(n); for (let a = 0; a < m; a++) { let w = 0; for (let b = 0; b < m; b++) w += Li[b][a] * U[b][j]; const y = Y[a]; for (let i = 0; i < n; i++) o[i] += w * y[i]; } let mx = 0; for (const v of o) mx = Math.max(mx, Math.abs(v)); if (mx) for (let i = 0; i < n; i++) o[i] /= mx; return o; });
      W.X = X; W.v = X[H.findIndex((r, i) => r[i] === mu)];
      if (it > 3 && Math.abs(mu - last) < 1e-5 * Math.abs(mu)) { W.done = mu > 0; return mu > 0 ? 1 / mu : Infinity; }
      last = mu;
    }
    return last > 0 ? 1 / last : Infinity;
  }
  /* The iteration above finds the largest |1/a|. In a frame with much tension (hanging, bracket) those are negative and hide the
     factor that is looked for. Then count the negative pivots of K + s*Kg (Sturm) to get s just below it, and iterate from there. */
  function critical(F, V, N, W = {}, tension) { // W.near: factor of a similar load case
    if (!tension) { const a = buckling(F, V, N, W); if (W.done) return a; }
    const at = s => { const v = F.assemble(N.map(q => q * s)), r = factor(F.P, v); return r.neg || r.bad >= 0 ? null : v; };
    const from = (s, v, its) => { const w = { X: W.X, its }, a = s + buckling(F, v, N, w); if (w.done) { W.X = w.X; W.v = w.v; W.done = true; return a; } return null; };
    let lo = 0, hi = 0, vl = null, s = Math.min(1000, W.near ? W.near * 0.85 : 30);
    const first = W.near && at(s); if (first) { const a = from(s, first, 8); if (a) return a; lo = s; vl = first; } else if (W.near) hi = s;
    while (!vl || !hi) { s = !hi ? lo ? Math.min(1000, lo * 3) : s : hi / 3; if (s < 1e-3) return hi; const v = at(s); if (v) { lo = s; vl = v; if (s >= 1000) { W.v = null; return Infinity; } } else hi = s; }
    for (let q = 0; q < 14; q++) { if (hi / lo < 1.8) { const a = from(lo, vl, 10 + q * 2); if (a) return a; } s = Math.sqrt(lo * hi); const v = at(s); if (v) { lo = s; vl = v; } else hi = s; }
    return lo; }
  const NS = 9;

  function analyze(cfg) {
    const M0 = build(cfg), M = M0.curve ? { ...M0, nodes: M0.nodes.map(p => ({ ...p, x: p.wx, z: p.wz })) } : M0, { c, nodes, members, sec, ties } = M, LC = loads(M), dpt = c.std === 'dpt', GF = dpt ? 2 : c._fs || 1.5, sfR = c.type === 'gondola' ? Math.max(10, c.sfRope) : c.sfRope; // suspended platforms that lift people: rope SF >= 10 by law (machinery regulation 2564 cl. 54(2))
    const fixed = new Set(), sup = [];
    const low = [];
    nodes.forEach((p, n) => { if (M.wire && p.sup) { for (let d = 0; d < 6; d++) fixed.add(n * 6 + d); sup.push(n); } else if (p.sup) { [0, 1, 2, 4].forEach(d => fixed.add(n * 6 + d)); sup.push(n); } else if (p.low) { [0, 2, 4].forEach(d => fixed.add(n * 6 + d)); low.push(n); } });
    const weld = m => !m.add && m.type === 'transom' && (c.type === 'bracket' || c.type === 'frame') || (c.type === 'gondola' && m.type !== 'wire' && m.type !== 'brace');
    if (M.wire && c.type === 'hang') { const std = new Set(); members.forEach(m => { if (m.type === 'standard') std.add(m.a).add(m.b); }); nodes.forEach((p, n) => { if (!std.has(n)) for (const d of [3, 4, 5]) fixed.add(n * 6 + d); else if (p.j === 1) fixed.add(n * 6 + 4); }); }
    for (const t of ties) { if (t.dir === 'z' || t.both) fixed.add(t.n * 6 + 2); if (t.dir === 'x' || t.both) fixed.add(t.n * 6); }
    // drop nodes that lost all members
    const used = new Set(); members.forEach(m => { used.add(m.a); used.add(m.b); }); nodes.forEach((_, n) => { if (!used.has(n)) for (let d = 0; d < 6; d++) fixed.add(n * 6 + d); });
    const hor = m => m.type === 'ledger' || m.type === 'transom', tf = c.joint === 'tf';
    const F = frame(nodes, members, sec, fixed, m => m.type === 'wire' ? 0 : m.type === 'standard' || weld(m) || (tf && hor(m)) ? Infinity : hor(m) ? c.kj : 0, m => tf && hor(m) && !weld(m), c.kj);
    const loc = (e, v) => e.R.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
    const K0 = F.assemble(), st = factor(F.P, K0);
    const det = { parts: Object.fromEntries(['G', 'Q', 'O'].map(k => [k, LC[k].parts || []])), wind: Object.fromEntries(Object.entries(LC).filter(([, v]) => v.lv).map(([k, v]) => [k, { cs: v.cs, lv: Object.entries(v.lv).map(([y, o]) => [+y, ...o]).sort((a, b) => a[0] - b[0]) }])), trib: M.tribMax, NS, sfR }; // intermediate values: read by the detailed report only
    const base = { det, model: pack(M0), loads: Object.fromEntries(Object.entries(LC).map(([k, v]) => [k, v.tot])), dof: F.P.n };
    if (st.bad >= 0 || st.neg) { const e = F.eq.indexOf(st.bad); const p = nodes[F.vn[Math.max(0, Math.floor(e / 6))]]; return { ...base, unstable: true, msg: `โครงสร้างเป็นกลไก (mechanism) บริเวณแกน X${p.i + 1} Z${p.k + 1} ระดับ ${p.j} ต้องเพิ่มค้ำยันทแยงหรือจุดยึด`, checks: [], ok: false }; }

    const runs = combos(c).map(cb => {
      const u = new Map(), pts = new Map(), nl = new Float64Array(nodes.length * 3);
      for (const [k, f] of Object.entries(cb.f)) { const L = LC[k]; for (const [m, w] of L.u) { const o = u.get(m) || [0, 0, 0]; for (let d = 0; d < 3; d++) o[d] += f * w[d]; u.set(m, o); } for (const [m, a, P] of L.p) { if (!pts.has(m)) pts.set(m, []); pts.get(m).push([a, P.map(v => v * f)]); } for (const [n, P] of L.n) for (let d = 0; d < 3; d++) nl[n * 3 + d] += f * P[d]; }
      const fe = members.map((m, i) => { const e = F.el[i], U = u.get(i), p = pts.get(i); return U || p ? { q: U ? loc(e, U) : [0, 0, 0], p: (p || []).map(([a, P]) => [a, loc(e, P)]) } : null; });
      const eqv = fe.map((l, i) => l && equiv(F.el[i], l.q, l.p));
      const vert = new Float64Array(nodes.length), rhs = new Float64Array(F.P.n);
      const put = (e, v) => { if (e >= 0) rhs[e] += v; };
      eqv.forEach((f, i) => { if (!f) return; const R = F.el[i].R, m = members[i]; for (let b = 0; b < 4; b++) { const n = b < 2 ? m.a : m.b, r = b % 2 * 3; for (let d = 0; d < 3; d++) { const v = f[b * 3] * R[0][d] + f[b * 3 + 1] * R[1][d] + f[b * 3 + 2] * R[2][d]; put(F.map[i][b * 3 + d], v); if (!r && d === 1) vert[n] -= v; } } });
      const D = cb.d === 'x' ? 0 : 2; // sway imperfection as equivalent horizontal forces
      let ehf = 0; const eh = new Float64Array(nodes.length); for (let n = 0; n < nodes.length; n++) { const h = eh[n] = cb.s * c.phi * Math.max(0, vert[n] - nl[n * 3 + 1]); nl[n * 3 + D] += h; ehf += h; for (let d = 0; d < 3; d++) put(F.eq[n * 6 + d], nl[n * 3 + d]); }
      return { cb, fe, eqv, nl, rhs, ehf, eh };
    });
    const ends = (r, x, N) => { // local end forces (12) per member, tension-positive N returned
      const q = [], ax = new Float64Array(members.length);
      F.el.forEach((e, i) => { const o = F.map[i], g = new Float64Array(12), l = new Float64Array(12), f = new Float64Array(12); for (let a = 0; a < 12; a++) g[a] = o[a] < 0 ? 0 : x[o[a]]; for (let b = 0; b < 4; b++) for (let a = 0; a < 3; a++) l[b * 3 + a] = e.R[a][0] * g[b * 3] + e.R[a][1] * g[b * 3 + 1] + e.R[a][2] * g[b * 3 + 2]; const E0 = r.eqv[i]; for (let a = 0; a < 12; a++) { let s = E0 ? -E0[a] : 0; for (let b = 0; b < 12; b++) s += (e.kc[a * 12 + b] + (N ? N[i] * e.sc[a * 12 + b] : 0)) * l[b]; f[a] = s; } q.push(f); ax[i] = (f[6] - f[0]) / 2; });
      return { q, ax };
    };
    for (const r of runs) { r.x = solve(F.P, K0, r.rhs.slice()); const e = ends(r, r.x); r.q = e.q; r.ax = r.ax0 = e.ax; r.maxC = Math.max(...members.map((m, i) => m.type === 'standard' ? -r.ax[i] : 0)); }
    if (cfg._model) return { E, G: Gs, c, nodes, members, sec, fixed, LC, runs, eq: F.eq, end: m => m.type === 'wire' ? 0 : m.type === 'standard' || weld(m) ? Infinity : tf && hor(m) ? 'line' : hor(m) ? c.kj : 0 }; // for export.js, first-order results
    const alpha = {}, crit = {}, lim = dpt ? 1.125 : 1.5, warm = {}, pull = M.air || c.type === 'bracket';
    for (const g of ['S', 'O']) { const r = runs.filter(r => r.cb.g === g).sort((a, b) => b.maxC - a.maxC)[0]; crit[g] = r; alpha[g] = r.bk = critical(F, K0, r.ax, warm[g] = {}, pull); r.mode = warm[g].v; warm[g].a = r.bk; }
    // the case with the most compression need not be the first to buckle: all cases, but in a design loop only near the limit
    const some = () => runs.filter(r => r.cb.g !== 'U' && r.bk != null), least = () => some().reduce((a, r) => r.bk < a.bk ? r : a);
    if (!c._fs && (!cfg._nolaw || least().bk >= lim && least().bk < lim * 1.2)) for (const r of runs) if (r.cb.g !== 'U' && r.bk == null) { const q = warm[r.cb.g], W = { X: q.X, near: isFinite(q.a) ? q.a : 0 }; r.bk = critical(F, K0, r.ax, W, pull); r.mode = W.v; Object.assign(q, { X: W.X, a: r.bk }); }
    const bLow = least(), buck = { min: bLow.bk, combo: runs.indexOf(bLow), need: lim * GF, fs: bLow.bk * GF, all: runs.map(r => r.cb.g === 'U' ? null : r.bk ?? null) };
    if (isFinite(bLow.bk) && bLow.mode) { let mx = 0, sx = 0, sy = 0, sz = 0; nodes.forEach((p, n) => { const q = [0, 1, 2].map(d => { const e = F.eq[n * 6 + d]; return e < 0 ? 0 : bLow.mode[e]; }), h = Math.hypot(...q); sx += q[0] ** 2; sy += q[1] ** 2; sz += q[2] ** 2; if (h > mx) { mx = h; buck.at = { i: p.i, k: p.k, y: p.y }; } }); buck.dir = sy > sx + sz ? 'y' : sx > 4 * sz ? 'x' : sz > 4 * sx ? 'z' : 'xz'; }
    let swayFail = false;
    for (const r of runs) if (r.cb.g !== 'U') { // second order: geometric stiffness from first-order axial forces
      const V = F.assemble(r.ax), s = factor(F.P, V);
      if (s.neg || s.bad >= 0) { swayFail = true; r.so = false; continue; }
      const N = r.ax; r.x = solve(F.P, V, r.rhs.slice()); const e = ends(r, r.x, N); r.q = e.q; r.ax = e.ax; r.so = true;
    }

    /* ---------- checks ---------- */
    const fyk = c.fy * 1000, gM = dpt ? 1 : c.gM, resOf = q => ({ q, N: q.A * fyk / gM, M: q.Wpl * fyk / gM, V: dpt ? 0.3 * fyk * q.A : 2 * q.A / Math.PI * fyk / Math.sqrt(3) / gM }), rc = new Map(), rs = m => { const q = m.s || sec; if (!rc.has(q)) rc.set(q, resOf(q)); return rc.get(q); };
    const { N: NplRd, M: MRd, V: VRd } = resOf(sec), MAcc = resOf(M.acc).M, MBar = resOf(M.bar).M;
    const tf0 = c.joint === 'tf', RaD = dpt && tf0 ? c.rCoup * GF : c.Rra / gM, SwD = dpt && tf0 ? c.sCoup * GF : c.Rsw / gM, dLim = dpt ? 200 : 100;
    const chi = (Lc, sec) => { if (dpt) { const r = fyk * sec.A / (Math.PI ** 2 * E * sec.I / Lc ** 2); return r <= 2.25 ? 0.658 ** r : 0.877 / r; } const lam = Math.sqrt(sec.A * fyk / (Math.PI ** 2 * E * sec.I / Lc ** 2)), f = 0.5 * (1 + c.alphaImp * (lam - 0.2) + lam * lam); return Math.min(1, 1 / (f + Math.sqrt(Math.max(0, f * f - lam * lam)))); };
    const Lcr = g => { const v = Math.PI * Math.sqrt(E * sec.I / (alpha[g] * Math.max(crit[g].maxC, 0.01))); return isFinite(v) ? v : 0; };
    const lcr = { S: Lcr('S'), O: Lcr('O') }; lcr.U = lcr.O; det.crit = Object.fromEntries(['S', 'O'].map(g => [g, { N: crit[g].maxC, combo: runs.indexOf(crit[g]) }]));
    const env = members.map(m => ({ u: 0, Nc: 0, Nt: 0, M: 0, V: 0, combo: 0, uJ: 0 }));
    const Rnode = nodes.map(() => null);
    const tfE = c.joint === 'tf' && c.type !== 'bracket' && c.type !== 'frame' && c.type !== 'gondola' && c.ecc > 0, legsAt = nodes.map(() => []), cutAt = members.map(() => []), spl = {}, Ec = { u: 0 };
    members.forEach((m, i) => { if (m.type !== 'standard') return; legsAt[m.a].push(i); legsAt[m.b].push(i); M.cuts.of[legPat(m)].forEach((y, q) => { const x = y - nodes[m.a].y; if (x >= 0 && x < m.L) cutAt[i].push([x, m.i + '.' + m.k + '.' + q, y]); }); });
    M.bcuts.runs.forEach((r, q) => { if (!r.foot) r.cuts.forEach((t, w) => cutAt[t.m].push([t.x, 'b' + q + '.' + w, r.y, t.b])); });
    const J = { ra: { u: 0 }, sw: { u: 0 }, pin: { u: 0 } }, jt = {}, defl = { u: 0 };
    runs.forEach((r, ri) => {
      r.st = new Float32Array(members.length * NS * 2);
      const Rx = new Float64Array(nodes.length * 3), line = new Map(), clip = new Map(), ur = new Float64Array(members.length);
      members.forEach((m, i) => {
        const f = r.q[i], e = F.el[i], L = e.L, l = r.fe[i], en = env[i]; let Mm = 0, Vm = 0, dv = 0, Nc = 0, Nt = 0;
        for (let s = 0; s < NS; s++) {
          const x = L * s / (NS - 1); let N = -f[0], Vy = f[1], Vz = f[2], Mz = -f[5] + f[1] * x, My = f[4] + f[2] * x;
          if (l) { N -= l.q[0] * x; Vy += l.q[1] * x; Vz += l.q[2] * x; Mz += l.q[1] * x * x / 2; My += l.q[2] * x * x / 2; for (const [a, P] of l.p) if (x > a) { N -= P[0]; Vy += P[1]; Vz += P[2]; Mz += P[1] * (x - a); My += P[2] * (x - a); } }
          const Mt = Math.hypot(My, Mz), Vt = Math.hypot(Vy, Vz); Mm = Math.max(Mm, Mt); Vm = Math.max(Vm, Vt); Nc = Math.max(Nc, -N); Nt = Math.max(Nt, N);
          r.st[(i * NS + s) * 2] = N; r.st[(i * NS + s) * 2 + 1] = m.type === 'standard' ? (Math.abs(My) > Math.abs(Mz) ? My : Mz) : Mz;
          dv += Mz * Math.min(x, L - x) / 2 * (s === 0 || s === NS - 1 ? 0.5 : 1) * L / (NS - 1) / (E * (m.s || sec).I);
        }
        if (m.type === 'wire') { const T = Nt / r.cb.k, u = sfR * T / (c.ropeMBL * c.ropeEff); en.Nt = Math.max(en.Nt, Nt); en.Nc = Math.max(en.Nc, Nc); if (T > (en.T || 0)) { en.T = T; en.u = u; en.combo = ri; } }
        else {
        const Lc = m.type === 'standard' ? (M.air ? m.Lb || L : Math.max(m.Lb || L, lcr[r.cb.g])) : m.half ? L / 2 : L, { q: ms, N: NplRd, M: MRd, V: VRd } = rs(m), xi = chi(Lc, ms);
        const u = r.cb.g !== 'U' && r.so === false ? 9.99 : Math.max(Nc / (xi * NplRd), Nt / NplRd) + Mm / MRd, uu = Math.max(u, Vm / VRd);
        en.Nc = Math.max(en.Nc, Nc); en.Nt = Math.max(en.Nt, Nt); en.M = Math.max(en.M, Mm); en.V = Math.max(en.V, Vm); ur[i] = u;
        for (const [x, key, y, bay] of cutAt[i]) { // splice: tension by friction and bending by the sleeve, compression by tube ends in contact
          let N = -f[0], Mz = -f[5] + f[1] * x, My = f[4] + f[2] * x; if (l) { N -= l.q[0] * x; Mz += l.q[1] * x * x / 2; My += l.q[2] * x * x / 2; for (const [a, P] of l.p) if (x > a) { N -= P[0]; Mz += P[1] * (x - a); My += P[2] * (x - a); } }
          const T = Math.max(0, N), Ms = Math.hypot(My, Mz), ut = T * gM / c.RsT, us = Math.max(ut, ut * (c.joint === 'tf' ? 0.5 : 1) + Ms * gM / c.RsM), s = spl[key]; if (!s || us > s.u) spl[key] = { u: us, N, T, M: Ms, y, id: m.id, i: m.i, k: m.k, combo: ri, dir: m.dir, bay }; }
        if (uu > en.u) { en.u = uu; en.combo = ri; en.Lc = Lc; en.chi = xi; en.N = Nc >= Nt ? -Nc : Nt; en.Mu = Mm; en.Ncu = Nc; en.Ntu = Nt; en.Vu = Vm; }
        if ((m.type === 'ledger' || m.type === 'transom') && r.cb.g === 'S') { const d = Math.abs(dv) / GF, ud = d / (L / dLim); if (ud > defl.u) Object.assign(defl, { u: ud, d, L, id: m.id, combo: ri }); }
        }
        for (const [n, o] of [[m.a, 0], [m.b, 6]]) {
          const G = [0, 1, 2].map(d => f[o] * e.R[0][d] + f[o + 1] * e.R[1][d] + f[o + 2] * e.R[2][d]);
          for (let d = 0; d < 3; d++) Rx[n * 3 + d] += G[d];
          if (m.add && !m.dir) { const key = 'c' + m.add + '.' + n, t = clip.get(key) || { F: [0, 0, 0], m: [] }; for (let d = 0; d < 3; d++) t.F[d] += G[d]; t.m.push(i); clip.set(key, t); } // what the coupler hands to the standard: both sides of the crossing together
          if ((m.type === 'ledger' || m.type === 'transom') && !weld(m)) { const key = c.joint === 'tf' && !(M.curve && m.dir === 'x') ? n + m.dir : n + m.dir + o; const t = line.get(key) || { F: [0, 0, 0], m: [] }; for (let d = 0; d < 3; d++) t.F[d] += G[d]; t.m.push(i); line.set(key, t); }
        }
        if (m.add && !m.dir) ; // couplers of a tube placed by hand: below
        else if (m.half) { const F1 = Math.max(Nc, Nt) / r.cb.k, uj = F1 / c.pinSWL; en.uJ = Math.max(en.uJ, uj); if (uj > J.pin.u) J.pin = { u: uj, F: F1, id: m.id, combo: ri }; }
        else if ((m.type === 'brace' && c.type !== 'bracket' && c.type !== 'gondola') || m.type === 'plan') { const F1 = Math.max(Nc, Nt), uj = F1 / SwD; en.uJ = Math.max(en.uJ, uj); if (uj > J.sw.u) J.sw = { u: uj, F: F1, id: m.id, combo: ri }; }
      });
      for (const [key, t] of clip) { const f = Math.hypot(...t.F), uj = f / SwD; if (!jt[key] || uj > jt[key].u) jt[key] = { u: uj, F: f, combo: ri }; for (const i of t.m) env[i].uJ = Math.max(env[i].uJ, uj); if (uj > J.sw.u) J.sw = { u: uj, F: f, id: members[t.m[0]].id, combo: ri }; }
      for (const [key, t] of line) { const f = Math.hypot(...t.F), uj = f / RaD; if (!jt[key] || uj > jt[key].u) jt[key] = { u: uj, F: f, combo: ri }; for (const i of t.m) env[i].uJ = Math.max(env[i].uJ, uj); if (uj > J.ra.u) J.ra = { u: uj, F: f, id: members[t.m[0]].id, combo: ri }; }
      if (tfE) { const add = new Map(); for (const [key, t] of line) { const n = parseInt(key, 10), q = add.get(n) || [0, 0]; q[key.includes('x') ? 0 : 1] += Math.abs(t.F[1]); add.set(n, q); } // beams are clamped beside the standard: V·e, shared by the tube above and below
        for (const [n, q] of add) { const L = legsAt[n]; if (!L.length) continue; const F = Math.hypot(...q), dM = F * c.ecc / 1000 / L.length; for (const i of L) { const u = ur[i] + dM / MRd; if (u > Ec.u) Object.assign(Ec, { u, u0: ur[i], dM, F, share: L.length, id: members[i].id, n, combo: ri }); } } }
      const store = (n, dirs) => { const v = [0, 0, 0]; dirs.forEach(d => v[d] = Rx[n * 3 + d] - r.nl[n * 3 + d]); return v; };
      r.base = sup.map(n => store(n, [0, 1, 2])); r.low = low.map(n => store(n, [0, 2])); r.tie = ties.map(t => store(t.n, t.both ? [0, 2] : t.dir === 'x' ? [0] : [2]));
      r.u = new Float32Array(nodes.length * 3); for (let n = 0; n < nodes.length; n++) for (let d = 0; d < 3; d++) { const e = F.eq[n * 6 + d]; r.u[n * 3 + d] = e < 0 ? 0 : r.x[e]; }
    });
    Object.assign(det, { ra: J.ra, sw: J.sw, pin: J.pin, ecc: Ec, defl, dLim });
    const checks = [], put = (g, name, u, txt, o = {}) => checks.push({ g, name, u, txt, ...o });
    const f2 = v => v.toFixed(2);
    const byType = t => { let b = -1; members.forEach((m, i) => { if (m.type === t && (b < 0 || env[i].u > env[b].u)) b = i; }); return b; };
    for (const [t, nm] of [['standard', c.type === 'gondola' ? 'เสาราวและโครงยึดรอก' : M.wire ? 'เสาระหว่างชั้น' : c.type === 'hang' ? 'ท่อแขวน (hanger)' : c.type === 'bracket' ? 'ขาแนวตั้งของเท้าแขน' : c.type === 'frame' ? 'ขาโครง (frame leg)' : 'เสาตั้ง (standard)'], ['ledger', 'คานยาว (ledger)'], ['transom', c.type === 'bracket' ? 'แขนรับพื้นของเท้าแขน' : c.type === 'frame' ? 'คานบนของโครง (ค่าเทียบเท่า)' : 'คานขวาง (transom)'], ['brace', c.type === 'bracket' ? 'ค้ำเฉียงของเท้าแขน' : c.type === 'frame' ? 'ค้ำยันกากบาท' : 'ค้ำยันทแยง (brace)'], ['plan', 'ค้ำยันแนวราบ (plan brace)']]) {
      const i = byType(t); if (i < 0) continue; const e = env[i], { N: NplRd, M: MRd } = rs(members[i]);
      put('member', nm, e.u, `N = ${f2(e.N ?? 0)} kN, M = ${(e.Mu ?? 0).toFixed(3)} kNm, Lcr = ${f2(e.Lc ?? 0)} m, χ = ${f2(e.chi ?? 0)} → ${dpt ? 'Pn' : 'Nb,Rd'} = ${f2((e.chi ?? 0) * NplRd)} kN, ${dpt ? 'Mn' : 'Mpl,Rd'} = ${MRd.toFixed(3)} kNm${dpt ? ' (แรงคูณ 2.0 แล้ว)' : ''}`, { id: members[i].id, combo: e.combo, ref: 'BS EN 1993-1-1 6.3', key: t });
    }
    if (J.pin.id) put('joint', 'สลักล็อกค้ำยันกากบาท', J.pin.u, `แรงใช้งาน ${f2(J.pin.F)} kN ≤ ที่ยอมให้ ${f2(c.pinSWL)} kN`, { id: J.pin.id, combo: J.pin.combo, ref: 'ข้อมูลผู้ผลิต', key: 'pin' });
    { const i = byType('wire'); if (i >= 0) { const T = env[i].T || 0; put('rope', 'ลวดสลิง (suspension rope)', env[i].u, `แรงดึงใช้งาน ${f2(T)} kN, แรงขาด ${f2(c.ropeMBL)} kN × ${c.ropeEff} = ${f2(c.ropeMBL * c.ropeEff)} kN → SF ${T > 0.001 ? (c.ropeMBL * c.ropeEff / T).toFixed(1) : '-'} ≥ ${sfR}`, { id: members[i].id, combo: env[i].combo, ref: c.type === 'gondola' ? 'กฎกระทรวงแรงงาน (เครื่องจักร ปั้นจั่น หม้อน้ำ) 2564 ข้อ 54(2)' : 'OSHA 1926.451(a)(3)-(4)', key: 'rope', keep: true }); } }
    if (c.type !== 'gondola') put('joint', c.joint === 'tf' ? 'ข้อต่อฉาก (right-angle coupler)' : 'หัวต่อคานกับเสา (node connection)', J.ra.u, dpt ? `แรงใช้งาน ${f2((J.ra.F || 0) / GF)} kN ≤ ที่ยอมให้ ${f2(RaD / GF)} kN` : `F = ${f2(J.ra.F || 0)} kN ≤ ${f2(c.Rra)}/${gM} = ${f2(c.Rra / gM)} kN`, { id: J.ra.id, combo: J.ra.combo, ref: 'BS EN 12811-1 Annex C / BS EN 74-1', key: 'ra' });
    if (Ec.id) put('member', 'เสารวมแรงเยื้องศูนย์ที่ข้อต่อ', Ec.u, `คานหนีบข้างเสา เยื้อง ${c.ecc} mm: แรง ${f2(Ec.F)} kN → ΔM = ${Ec.dM.toFixed(3)} kNm ${Ec.share > 1 ? '(แบ่งครึ่งบน/ล่าง) ' : ''}เพิ่มจาก ${(Ec.u0 * 100).toFixed(0)}% เป็น ${(Ec.u * 100).toFixed(0)}% ที่ X${nodes[Ec.n].i + 1}/Z${nodes[Ec.n].k + 1} ระดับ ${nodes[Ec.n].j}`, { id: Ec.id, combo: Ec.combo, ref: 'สมดุลแรงที่ข้อต่อ (เกณฑ์โปรแกรม)', key: 'ecc', keep: true });
    for (const W of [0, 1]) { const s = Object.values(spl).filter(q => !!q.dir === !!W).reduce((a, b) => !a || b.u > a.u ? b : a, null); if (s) det[W ? 'splB' : 'splice'] = s; if (s) put('joint', W ? 'รอยต่อคาน (sleeve coupler)' : c.joint === 'tf' ? 'รอยต่อเสา (sleeve coupler)' : 'รอยต่อเสา (spigot)', s.u, `${s.T * gM / c.RsT >= s.u - 1e-9 && s.T > 0 ? `แรงดึง ${f2(s.T)} kN ≤ ${f2(c.RsT / gM)} kN` : `ดึง ${f2(s.T)} kN ÷ ${c.joint === 'tf' ? '(2 × ' : ''}${f2(c.RsT / gM)} kN${c.joint === 'tf' ? ')' : ''} + ดัด ${s.M.toFixed(3)} kNm ÷ ${(c.RsM / gM).toFixed(3)} kNm`}${s.N < 0 ? ` (แรงอัด ${f2(-s.N)} kN ถ่ายผ่านปลายท่อชนกัน)` : ''} ที่ ${s.dir ? `${s.dir === 'x' ? 'แนว Z' + (s.k + 1) + ' ช่วง X' : 'แนว X' + (s.i + 1) + ' ช่วง Z'}${s.bay + 1}–${s.bay + 2}` : `X${s.i + 1}/Z${s.k + 1}`} ระดับ +${f2(s.y)} m`, { id: s.id, combo: s.combo, ref: c.joint === 'tf' ? 'BS EN 12811-1 สมการ (11), ตาราง C.1' : 'ข้อมูลผู้ผลิต', key: W ? 'splB' : 'splice', keep: true }); }
    if (J.sw.id) put('joint', 'ข้อต่อค้ำยัน (swivel coupler)', J.sw.u, dpt ? `แรงใช้งาน ${f2(J.sw.F / GF)} kN ≤ ที่ยอมให้ ${f2(SwD / GF)} kN` : `F = ${f2(J.sw.F)} kN ≤ ${f2(c.Rsw / gM)} kN`, { id: J.sw.id, combo: J.sw.combo, ref: 'BS EN 12811-1 Annex C / BS EN 74-1', key: 'sw' });
    if (ties.length) { let b = { u: 0, F: 0 }; const mt = ties.map(() => 0); runs.forEach((r, ri) => r.tie.forEach((v, i) => { const f = Math.hypot(...v) / r.cb.k; mt[i] = Math.max(mt[i], f); if (f > b.F) b = { F: f, u: f / c.tieSWL, i, combo: ri }; })); base.tieMax = mt; det.tie = b; const p = nodes[ties[b.i ?? 0].n]; put('tie', M.wire ? 'จุดรั้งกันแกว่ง' : 'จุดยึดผนัง (tie)', b.u, `แรงใช้งาน ${f2(b.F)} kN ≤ SWL ${f2(c.tieSWL)} kN ที่แกน X${p.i + 1} ระดับ ${p.j}`, { combo: b.combo, ref: 'BS 5975 / NASC TG4', key: 'tie' }); }
    let bm = { F: 0 }, up = { F: 0 }; const bMax = sup.map(() => 0), bMin = sup.map(() => 1e9);
    runs.forEach((r, ri) => r.base.forEach((v, i) => { const s = v[1] / r.cb.k; bMax[i] = Math.max(bMax[i], s); if (r.cb.g === 'U') { bMin[i] = Math.min(bMin[i], v[1]); if (-v[1] > up.F) up = { F: -v[1], i, combo: ri }; } if (s > bm.F) bm = { F: s, i, combo: ri }; }));
    det.bm = bm; det.up = up;
    const pn = i => { const p = nodes[sup[i ?? 0]]; return `X${p.i + 1}/Z${p.k + 1}`; };
    if (M.air) { // hangers / wall anchors instead of a base
      const gd = c.type === 'gondola', hg = c.type === 'hang' || gd, swl = gd ? c.hoistWLL : hg ? c.hangSWL : c.ancSWL, an = sup.map(() => ({ F: 0, V: 0, H: 0, u: 0 })), lw = low.map(() => ({ push: 0, pull: 0 })); let w = { u: 0, F: 0 }, sl = { F: 0 };
      runs.forEach((r, ri) => { r.base.forEach((v, i) => { const g = r.cb.k, V = v[1] / g, H = Math.hypot(v[0], v[2]) / g, F = Math.hypot(V, H), a = an[i]; a.F = Math.max(a.F, F); a.V = Math.max(a.V, V); a.H = Math.max(a.H, H); a.u = a.F / swl; if (F > w.F) w = { u: F / swl, F, V, H, i, combo: ri }; if (hg && -v[1] > sl.F) sl = { F: -v[1], i, combo: ri }; });
        r.low.forEach((v, i) => { const z = v[2] / r.cb.k; lw[i].push = Math.max(lw[i].push, z); lw[i].pull = Math.max(lw[i].pull, -z); }); });
      base.anch = an; base.lowR = lw; det.anch = w; det.slack = sl; det.swl = swl;
      if (gd) { const OS = { keep: true, ref: 'OSHA 1926.451(a)(2), (a)(4), (d)' }, need = Math.max(c.sfRig * c.hoistWLL, 1.5 * c.stallK * c.hoistWLL), Zb = ((c.obH / 1000) ** 3 - ((c.obH - 2 * c.obT) / 1000) ** 3) / 4, gb = 4 * (c.obH - c.obT) * c.obT / 1e6 * 78.5, Mb = need * c.obA + gb * c.obA ** 2 / 2, Mp = Zb * fyk, Wb = gb * (c.obA + c.obB), rig = base.rig = { need, Mb, Mp, gb, Wb, Rf: c.hoistWLL * (1 + c.obA / c.obB) + Wb, Rs: need * (1 + c.obA / c.obB) + Wb, tip: need * c.obA, res: c.cwW * c.obB };
        put('base', 'รอกไฟฟ้า (hoist)', w.u, `แรงดึงที่จุดแขวน ${f2(w.F)} kN (รวมรอกและสลิง) ≤ พิกัดรอก ${f2(c.hoistWLL)} kN ที่ X${nodes[sup[w.i ?? 0]].i + 1}`, { combo: w.combo, ref: 'ข้อมูลผู้ผลิต', key: 'hoist', keep: true });
        put('base', 'ลวดสลิงเทียบพิกัดรอกและแรง stall', Math.max(sfR * c.hoistWLL, 2 * c.stallK * c.hoistWLL) / (c.ropeMBL * c.ropeEff), `ต้องการค่ามากกว่าของ ${sfR} × ${f2(c.hoistWLL)} kN และ 2 × stall ${f2(c.stallK * c.hoistWLL)} kN = ${f2(Math.max(sfR * c.hoistWLL, 2 * c.stallK * c.hoistWLL))} kN ≤ ${f2(c.ropeMBL * c.ropeEff)} kN`, { ...OS, ref: 'กฎกระทรวงแรงงาน (เครื่องจักร ปั้นจั่น หม้อน้ำ) 2564 ข้อ 3, 54(2) / OSHA 1926.451', key: 'rope' });
        put('base', 'น้ำหนักถ่วงคานแขวน (พลิกคว่ำ)', rig.tip / rig.res, `Mต้าน ${f2(c.cwW)} kN × ${f2(c.obB)} m = ${f2(rig.res)} kNm ≥ แรงออกแบบ ${f2(need)} kN × ${f2(c.obA)} m = ${f2(rig.tip)} kNm (มากกว่าของ ${c.sfRig} เท่าพิกัดรอก และ 1.5 เท่า stall)`, { ...OS, key: 'cw' });
        put('base', 'คานแขวนบนดาดฟ้า (outrigger beam)', Mb / Mp, `กล่อง ${c.obH}×${c.obH}×${c.obT} mm: M = ${f2(Mb)} kNm ≤ Mp = ${f2(Mp)} kNm`, { ...OS, key: 'obeam' });
        const g0 = c.width / 2 + c.gap + 0.2; put('base', 'ระยะยื่นคานแขวน', g0 / c.obA, `ยื่น ${f2(c.obA)} m ≥ ครึ่งกว้างกระเช้า + ช่องว่างถึงอาคาร + 0.20 = ${f2(g0)} m`, { ref: 'เกณฑ์โปรแกรม', key: 'oba', keep: true }); if (c.roofH < M.ys[2] + 1.6 - 1e-6) put('base', 'ระดับคานแขวนต่ำเกินไป', 9.99, `ต้องสูงกว่าราวบนอย่างน้อย 1.60 m`, { ref: 'เกณฑ์โปรแกรม', key: 'roof', keep: true });
      } else put('base', hg ? 'จุดแขวน (แรงดึงรวมแรงราบ)' : 'จุดยึดบนของเท้าแขน (แรงดึงรวมแรงเฉือน)', w.u, `แรงใช้งาน ${f2(w.F)} kN (แนวดิ่ง ${f2(w.V ?? 0)} kN, แนวราบ ${f2(w.H ?? 0)} kN) ≤ ที่ยอมให้ ${f2(swl)} kN ที่ ${pn(w.i)}`, { combo: w.combo, ref: 'BS EN 12811-1 / ผู้ผลิต', key: hg ? 'hang' : 'anch' });
      if (M.wire) put('base', 'สลิงหย่อน', sl.F < 0.02 ? 0 : 1.5, sl.F < 0.02 ? 'สลิงตึงทุกกรณีรวมแรง' : `แบบจำลองมีแรงอัด ${f2(sl.F)} kN ที่ ${pn(sl.i)} สลิงรับไม่ได้ ผลคำนวณกรณีนี้ใช้ไม่ได้ ต้องเพิ่มน้ำหนักหรือรั้งลง`, { combo: sl.combo, ref: 'เกณฑ์โปรแกรม', key: 'wslack', keep: true });
      else if (hg) put('base', 'แรงกดย้อนที่ท่อแขวน', sl.F < 0.02 ? 0 : 1.01, sl.F < 0.02 ? 'ท่อแขวนรับแรงดึงทุกกรณี' : `มีแรงอัด ${f2(sl.F)} kN ที่ ${pn(sl.i)} จุดแขวนต้องเป็นแบบรับแรงอัดได้ (ห้ามใช้โซ่หรือสลิง)`, { warn: true, combo: sl.combo, ref: 'BS EN 12811-1', key: 'slack' });
      else { const pl = Math.max(0, ...lw.map(x => x.pull)), ps = Math.max(0, ...lw.map(x => x.push)); put('base', 'ปลายล่างของเท้าแขน', pl / swl, pl > 0.02 ? `แรงดึงออก ${f2(pl)} kN ต้องยึดปลายล่างด้วย (ยอมให้ ${f2(swl)} kN), แรงกดผนัง ${f2(ps)} kN` : `กดผนังตลอด สูงสุด ${f2(ps)} kN ต้องตรวจผนัง/เปลือกถัง ณ จุดกด`, { ref: 'BS EN 12811-1 / ผู้ผลิต', key: 'anch' }); }
    } else {
    put('base', 'แรงกดใต้แผ่นรองพื้น', bm.F / c.soleA / c.soil, `${f2(bm.F)} kN ÷ ${c.soleA} m² = ${f2(bm.F / c.soleA)} kPa ≤ ${c.soil} kPa ที่เสา ${pn(bm.i)}`, { combo: bm.combo, ref: 'BS 5975', key: 'base' });
    put('base', 'แรงยกตัวที่ฐาน (uplift)', up.F < 0.02 ? 0 : c.ballast > 0 ? up.F / c.ballast : 9.99, up.F < 0.02 ? 'ไม่มีแรงยกตัว' : `แรงดึงขึ้น ${f2(up.F)} kN ที่เสา ${pn(up.i)}, น้ำหนักถ่วง/สมอ ${f2(c.ballast)} kN ต่อขา`, { combo: up.combo, ref: 'BS EN 12811-1 (stability)', key: 'up' });
    }
    if (c.type === 'frame') { const m = new Map(); let w = { F: 0 }; runs.forEach((r, ri) => { m.clear(); r.base.forEach((v, i) => { const p = nodes[sup[i]].i; m.set(p, (m.get(p) || 0) + v[1] / r.cb.k); }); for (const [i, F] of m) if (F > w.F) w = { F, i, combo: ri }; }); det.fcap = w; put('base', 'น้ำหนักรวมต่อโครง', w.F / c.frameCap, `โครงแนว X${(w.i ?? 0) + 1}: ${f2(w.F)} kN ≤ ที่ยอมให้ ${f2(c.frameCap)} kN ต่อโครง`, { combo: w.combo, ref: 'ข้อมูลผู้ผลิต', key: 'fcap' }); }
    if (!ties.length && !M.air) { // overturning, characteristic values
      let worst = { fs: Infinity }; const Wt = -LC.G.tot[1];
      for (const d of ['x', 'z']) { let Mo = 0; const L = LC['M' + d], D = d === 'x' ? 0 : 2; for (const [m, w] of L.u) Mo += w[D] * members[m].L * (nodes[members[m].a].y + nodes[members[m].b].y) / 2; for (const [n, P] of L.n) Mo += P[D] * nodes[n].y; const B = d === 'x' && !M.curve ? M.xs[M.nx] : M.zs[M.nz], Ms = (Wt + c.ballast * sup.length) * B / 2, fs = Ms / Math.max(Mo, 1e-9); (det.ot ??= []).push({ d, Mo, Ms, fs, B, Wt }); if (fs < worst.fs) worst = { fs, d, Mo, Ms }; }
      put('base', 'การพลิกคว่ำ (overturning)', 1.5 / worst.fs, `ทิศ ${worst.d.toUpperCase()}: Mต้าน ${f2(worst.Ms)} / Mพลิก ${f2(worst.Mo)} kNm = ${f2(worst.fs)} ≥ 1.5`, { ref: 'BS 5975', key: 'ot' });
    }
    if (swayFail) put('global', 'เสถียรภาพรวม (second-order)', 9.99, 'โครงสร้างสูญเสียเสถียรภาพก่อนถึงแรงออกแบบ', { key: 'sway', ref: 'BS EN 1993-1-1 5.2' });
    const aMin = buck.min, aOf = g => Math.min(999, ...some().filter(r => r.cb.g === g).map(r => r.bk)); put('global', 'ตัวคูณแรงวิกฤต αcr', isFinite(aMin) ? lim / aMin : 0, `αcr = ${isFinite(aMin) ? f2(aMin) : '> 1000'} (ใช้งาน ${f2(aOf('S'))}, ลมสูงสุด ${f2(aOf('O'))})${isFinite(aMin) ? ` หรือ F.S. ${f2(buck.fs)} เท่าของแรงใช้งาน` : ''} เกณฑ์โปรแกรม ≥ ${dpt ? '1.125 บนแรงที่คูณ 2.0' : '1.5'}`, { key: 'sway', combo: buck.combo, ref: 'BS EN 1993-1-1 5.2.1' });
    if (defl.id) put('sls', 'การแอ่นตัวคานรับพื้น', defl.u, `δ = ${(defl.d * 1000).toFixed(1)} mm ≤ L/${dLim} = ${(defl.L * 1000 / dLim).toFixed(1)} mm`, { id: defl.id, combo: defl.combo, ref: 'BS EN 12811-1 6.3', key: 'defl' });
    // local platform checks
    const k = live(c);
    if (M.decks.length) {
      const spanOf = e => e.span === 'x' ? e.dx : e.dz, wOf = e => e.span === 'x' ? e.dz : e.dx;
      const s = Math.max(...M.cells.map(spanOf)) / (c.nInt + 1), W = Math.max(...M.cells.map(wOf));
      const wood = dpt && c.plankT, bMaxS = wood ? PLANK[c.plankT] : c.boardMax;
      put('deck', 'ระยะพาดแผ่นพื้น', s / bMaxS, `ระยะพาด ${f2(s)} m ≤ ${f2(bMaxS)} m${wood ? ` (ไม้หนา ${c.plankT} mm)` : ''}`, { ref: 'BS 2482 / ผู้ผลิต', key: 'span' });
      if (wood) { const Zp = 0.225 * (c.plankT / 1000) ** 2 / 6, sw = c.gDeck * 0.225 * s * s / 8, m1 = Math.max(k.q * 0.225 * s * s / 8, k.P * s / 4) + sw, sg = m1 / Zp / 1000; put('deck', 'กำลังดัดแผ่นพื้นไม้', sg / (49.05 / 4), `แผ่นกว้าง 225 mm, M = ${m1.toFixed(3)} kNm → ${sg.toFixed(1)} MPa ≤ 49.05/4 = 12.26 MPa`, { key: 'plank' }); }
      base.local = { W, w: k.q * s * W + (M.bar.g + c.gDeck * s) * W, P: k.P, s };
      const g = GF * (M.bar.g + c.gDeck * s) * W * W / 8, a = k.ap * W;
      const Ms = [['UDL', GF * k.q * s * W * W / 8], ['แรงจุด', GF * k.P * W / 4], ['partial area', a ? GF * k.q2 * s * a * (2 * W - a) / 8 : 0]].sort((x, y) => y[1] - x[1])[0];
      put('deck', 'คานรับพื้นเฉพาะจุด (local transom)', (g + Ms[1]) / MBar, `ช่วง ${f2(W)} m, M = ${(g + Ms[1]).toFixed(3)} kNm (ควบคุมโดย ${Ms[0]}) ≤ ${MBar.toFixed(3)} kNm`, { ref: 'BS EN 12811-1 6.2.2', key: 'local' });
      const gl = members.filter(m => m.rail).reduce((a, m) => Math.max(a, m.L), 0);
      if (gl && dpt) { const u2 = GF * 0.883 * gl / 4 / MAcc, u3 = GF * 0.883 * c.hRail / MAcc;
        put('deck', 'ราวกันตก (guardrail)', u2, `ช่วง ${f2(gl)} m, แรงจุด 0.883 kN × 2.0 → M = ${(GF * 0.883 * gl / 4).toFixed(3)} ≤ ${MAcc.toFixed(3)} kNm`, { key: 'guard' });
        put('deck', 'เสาราวกันตก', u3, `ยื่น ${f2(c.hRail)} m, แรงที่หัวเสา 0.883 kN × 2.0 → M = ${(GF * 0.883 * c.hRail).toFixed(3)} ≤ ${MAcc.toFixed(3)} kNm`, { key: 'post' });
      } else if (gl) { const d = 0.3 * gl ** 3 / (48 * E * M.acc.I) * 1000, u2 = 1.25 * gl / 4 / (M.acc.Wpl * fyk); put('deck', 'ราวกันตก (guardrail)', Math.max(d / 35, u2), `ช่วง ${f2(gl)} m: 0.3 kN → δ = ${d.toFixed(1)} ≤ 35 mm; 1.25 kN (accidental) → ${(u2 * 100).toFixed(0)}% ของ Mpl`, { ref: 'BS EN 12811-1 6.2.5', key: 'guard' }); }
    }
    if (M.way && !dpt) { const w = M.way, h = Math.max(...w.fl.map(q => q.h)), H1 = Math.min(...w.fl.map(q => q.hole[1] - q.hole[0])), sl = Math.max(...w.fl.map(q => q.h / Math.max(q.run, 1e-3)));
      put('deck', 'ระยะชานพักของบันได', h / 6, `สูงสุดช่วงละ ${f2(h)} m ≤ 6.00 m, ชานพัก ${w.land.length} ชั้น (เกณฑ์ มยผ. 1571-62 ข้อ 4.13.2)`, { ref: 'มยผ. 1571-62 ข้อ 4.13.2(5)', key: 'land' });
      put('deck', 'ช่องเปิดบันไดบนพื้น', Math.max(OPEN[0] / H1, OPEN[1] / 0.5), `ยาว ${f2(H1)} m ≥ 0.60 m, กว้าง 0.50 m ≥ 0.45 m มีฝาปิด`, { ref: 'BS EN 12811-1 5.8.3', key: 'hole', rule: true, warn: true });
      put('deck', 'ชนิดและความชันบันได', w.type === 'cat' || w.fl.some(q => q.tight || q.over) ? 1.5 : sl > 6 + 1e-6 ? sl / 6 : 0, w.type === 'cat' ? 'BS EN 12811-1 ให้ใช้บันไดเอียงหรือบันไดขั้น บันไดลิงต้องได้รับอนุมัติเป็นกรณี' : w.fl.some(q => q.tight) ? 'ช่วงเสาสั้นเกินไปสำหรับบันไดพาด ให้เพิ่มช่วงเสาหรือลดระยะชานพัก' : w.fl.some(q => q.over) ? 'ตีนบันไดอยู่เหนือช่องเปิดของช่วงล่าง ให้เพิ่มความกว้างช่องบันไดเป็นอย่างน้อย 1.06 m เพื่อวางบันไดสลับข้าง' : `ลาด 1:${sl.toFixed(1)} อยู่ระหว่าง 1:4 ถึง 1:6`, { ref: 'BS EN 12811-1 5.8.1', key: 'lad', rule: true, warn: true }); }
    if (M.plats.length) { const ids = new Set(members.map(m => m.id)), miss = new Set(); for (const { j, e } of M.plats) for (const id of [`T${e.i}.${j}.${e.k}`, `T${e.i + 1}.${j}.${e.k}`, `L${e.i}.${j}.${e.k}`, `L${e.i}.${j}.${e.k + 1}`]) if (M.removed.some(m => m.id === id) && !ids.has(id)) miss.add(id);
      if (miss.size) put('deck', 'คานรองรับพื้นถูกถอด', 9.99, `พื้นขาดคานรับ ${miss.size} ตัว: ${[...miss].slice(0, 6).join(', ')}${miss.size > 6 ? ' …' : ''} น้ำหนักส่วนนั้นไม่ได้ลงโครงในแบบจำลอง ผลรายการอื่นจึงต่ำกว่าจริง ให้ใส่คานคืนหรือเลิกปูพื้นชั้นนั้น`, { ref: 'เกณฑ์โปรแกรม', key: 'bear', keep: true }); }
    if (dpt) rulesDPT(M, put, { checks, env, bm, GF, NplRd, MRd, f2 });
    const worst = () => { let s = { u: 0, id: '' }, j = { u: 0, n: '' }; members.forEach((m, i) => { if (m.type !== 'wire' && env[i].u > s.u) s = { u: env[i].u, id: m.id }; }); if (Ec.id && Ec.u > s.u) s = { u: Ec.u, id: Ec.id }; const lo = checks.find(x => x.key === 'local'); if (lo && lo.u > s.u) s = { u: lo.u, id: 'คานรับพื้น' };
      for (const [n, o] of [['ข้อต่อฉากหรือหัวต่อคาน', J.ra], ['ข้อต่อค้ำยัน', J.sw], ...Object.values(spl).map(q => ['รอยต่อท่อ', q])]) if (o.u > j.u) j = { u: o.u, n }; return { s, j, fail: swayFail }; };
    if (c._fs) return { twice: worst() }; // second pass for the law check: real analysis at twice the working load, characteristic resistances
    if (!cfg._nolaw) { const tw = dpt ? worst() : analyze({ ...cfg, gM: 1, _fs: 2 }).twice; base.law = lawRows(M, { checks, tw, dpt, k }); }
    const ok = checks.every(x => x.u <= 1.0005 || x.warn);
    let sway = 0; runs.forEach(r => { if (r.cb.g !== 'U') for (let n = 0; n < nodes.length; n++) sway = Math.max(sway, Math.hypot(r.u[n * 3], r.u[n * 3 + 2]) / GF); });
    return { ...base, GF, ok, jt, spl, RsT: c.RsT / gM, RsM: c.RsM / gM, RaD, SwD, _F: cfg._debug && { F, K0, N: crit, R: runs }, checks, env, alpha, buck, lcr, sway, qpTop: qp(c, M.H), sec, res: { NplRd, MRd, VRd }, sup, low, bMax, bMin, combos: runs.map(r => ({ name: r.cb.name, g: r.cb.g, f: r.cb.f, d: r.cb.d, k: r.cb.k, ehf: r.ehf, so: r.so, u: r.u, st: r.st, base: r.base, tie: r.tie, low: r.low })), sumG: -LC.G.tot[1] };
  }
  const pack = M => { const { N, cell, ...o } = M; return o; };

  /* ---------- Department of Labour Protection announcement 2564 cl. 20 (falsework: ministerial regulation 2564 cl. 13): both standards ---------- */
  function lawRows(M, { checks, tw, dpt, k }) {
    const { c } = M, sh = c.type === 'shore', cl = (a, b) => sh ? `กฎกระทรวงนั่งร้านและค้ำยัน 2564 ข้อ 13${b}` : `ประกาศกรมสวัสดิการฯ 2564 ข้อ 20${a}`, out = [], f2 = v => v.toFixed(2);
    const ksc = c.fy * 1000 / 98.0665, use = (key, name, ref, u, txt) => out.push({ key, name, ref, u, need: 2, ok: u <= 1.0005, txt });
    out.push({ key: 'fy', name: 'จุดครากของเหล็ก', ref: cl('(2)', '(3)'), ok: ksc >= 2400, val: `${Math.floor(ksc).toLocaleString('en')} ksc`, txt: `fy ${c.fy} MPa = ${Math.floor(ksc).toLocaleString('en')} กก./ตร.ซม. ต้องไม่น้อยกว่า 2,400` });
    const { s, j, fail } = tw || { s: {}, j: {}, fail: true };
    use('steel', 'ค่าความปลอดภัยของท่อเหล็ก', cl('(2), (5)', '(1), (3)'), fail ? 9.99 : s.u, fail ? 'โครงเสียเสถียรภาพก่อนถึง 2 เท่าของแรงใช้งาน' : `วิเคราะห์ที่ 2 เท่าของแรงใช้งาน ใช้กำลังมากสุดที่ ${s.id}`);
    if ((j.n || fail) && c.type !== 'gondola') use('joint', 'ค่าความปลอดภัยของข้อต่อ', cl('(5)', '(1), (4)'), fail ? 9.99 : j.u, fail ? 'โครงเสียเสถียรภาพก่อนถึง 2 เท่าของแรงใช้งาน' : `วิเคราะห์ที่ 2 เท่าของแรงใช้งาน ใช้กำลังมากสุดที่${j.n}${dpt && c.joint === 'tf' ? ' โดยถือว่าค่าที่ยอมให้ที่กรอกรวมค่าความปลอดภัย 2 แล้ว' : ''}`);
    const b = checks.filter(x => ['base', 'hang', 'anch', 'hoist'].includes(x.key)).sort((a, q) => q.u - a.u)[0];
    if (b) use('base', M.air ? 'จุดแขวนหรือจุดยึดที่รองรับ' : 'ฐานที่รองรับ', cl('(4)', '(5)'), b.u, 'โดยถือว่าค่าที่ยอมให้ที่กรอกรวมค่าความปลอดภัย 2 แล้ว ต้องมีเอกสารยืนยัน');
    if (c.plankT && M.decks.length && !sh) { const L = Math.max(...M.cells.map(e => e.span === 'x' ? e.dx : e.dz)) / (c.nInt + 1), Z = 0.225 * (c.plankT / 1000) ** 2 / 6, m1 = Math.max(k.q * 0.225 * L * L / 8, k.P * L / 4) + c.gDeck * 0.225 * L * L / 8, sg = m1 / Z / 98.0665, need = Math.max(300, Math.ceil(4 * sg));
      out.push({ key: 'wood', name: 'ค่าความปลอดภัยของแผ่นพื้นไม้', ref: cl('(1), (6)', ''), need: 4, fs: 500 / sg, ok: sg <= 125, txt: `ไม้หนา ${c.plankT} mm พาด ${f2(L)} m หน่วยแรงดัด ${sg.toFixed(0)} กก./ตร.ซม. คิดจากไม้ที่มีหน่วยแรงดัดประลัย 500 ต้องมีเอกสารยืนยันว่าไม้ที่ใช้ได้ไม่น้อยกว่า ${need} กก./ตร.ซม.` }); }
    return out;
  }

  /* ---------- มยผ. 1571-62: dimensional rules, references ---------- */
  const DREF = { standard: '4.3 · AISC 360-10 E3, F8', ledger: '4.3 · AISC 360-10 F8', transom: '4.3 · AISC 360-10 F8', brace: '4.3 · AISC 360-10 E3', plan: '4.3 · AISC 360-10 E3', ra: '4.3, ตาราง ค5', sw: '4.3, ตาราง ค5', tie: '4.6.1.1(2), 4.7', base: '4.5', up: '4.3(4), 4.6', ot: '4.3(4)', sway: '4.6, 4.10', defl: '4.9', span: 'ตารางที่ 2', plank: '4.2, 4.3(3)', local: '4.3, 4.4', guard: '4.12', post: '4.12', hang: '4.3(2)', slack: '4.3(2), 4.6', anch: '3.3, 4.3(2)', fcap: '4.3, ตาราง ค1', pin: '3.1.2(5)' };
  const sup0 = M => M.nodes.reduce((a, p, n) => (p.sup && a.push(n), a), []);
  function rulesDPT(M, put, { checks, env, bm, GF, NplRd, MRd, f2 }) {
    const { c, members, ties, H } = M, sh = c.type === 'shore', hg = c.type === 'hang', br = c.type === 'bracket', fr = c.type === 'frame', gd = c.type === 'gondola', X = M.xs[M.nx], Z = M.zs[M.nz], B = c.type === 'tied' || c.type === 'ring' || fr || gd ? c.width : Math.min(X, Z), EPS = 1e-6;
    for (const x of checks) if (DREF[x.key]) x.ref = 'มยผ. 1571-62 ข้อ ' + DREF[x.key]; else if (!x.keep) delete x.ref;
    const wr = M.wire;
    if (!M.air) put('base', 'แผ่นรองเสา (แรงตามแนวแกน)', bm.F / c.baseCap, `${f2(bm.F)} kN ≤ ที่ยอมให้ ${f2(c.baseCap)} kN`, { combo: bm.combo, ref: 'มยผ. 1571-62 ตาราง ค5', key: 'bcap' });
    if (sh) { const P = GF * M.tribMax * (c.slab * CONC + c.gForm + c.qCon), Mh = 0.05 * P * c.uExt, r = c.fy * 1000 * M.sec.A / (Math.PI ** 2 * E * M.sec.I / (2 * c.uExt) ** 2), Pn = NplRd * (r <= 2.25 ? 0.658 ** r : 0.877 / r);
      put('head', 'ปลายเสายื่น / U-head', P / Pn + Mh / MRd, `P = ${f2(P)} kN (คูณ 2.0), M = 5%P × ${f2(c.uExt)} m = ${Mh.toFixed(3)} kNm, K = 2 (ใช้หน้าตัดท่อเสา)`, { ref: 'มยผ. 1571-62 ข้อ 5.5', key: 'head' }); }
    const rule = (name, ref, u, txt, key, o = {}) => put('rule', name, u, txt, { ref: 'มยผ. 1571-62 ข้อ ' + ref, key, rule: true, ...o }), must = b => b ? 0 : 1.5, W = { warn: true };
    const upTo = (v, m) => v / m, atLeast = (v, m) => m / Math.max(v, 1e-6), len = f => members.reduce((a, m) => f(m) ? Math.max(a, m.L) : a, 0), lv = Math.max(M.air ? 0 : c.lift1, c.lifts > 1 ? c.lift : 0);
    rule('กำลังครากเหล็ก', '4.2', atLeast(c.fy, 245), `fy ${c.fy} MPa ต้องไม่น้อยกว่า 245 MPa`, 'fy');
    if (fr) { rule('ท่อยึดปลายล่างโครง', '3.1.2(1)(ข)', upTo(c.footH, 0.5), `${f2(c.footH)} m ต้องไม่เกิน 0.50 m เมื่อปรับระดับฐานเกิน 0.15 m`, 'foot'); rule('ความสูงถึงคานตัวแรก', '3.1.2(1)(ก)', upTo(c.lift1, 2.1), `${f2(c.lift1)} m ต้องไม่เกิน 2.10 m เมื่อปรับระดับฐานเกิน 0.15 m`, 'first');
      rule('ท่อยึดโครงที่พื้นทุกชั้น', '3.1.2(2)', must(M.decks.every(j => { let n = 0; for (const m of members) if (m.type === 'ledger' && m.j === j) n++; return n >= 2 * M.nx; })), 'ท่อเหล็กยึดโครงด้วยแคลมป์ตายทั้งสองด้านที่ทุกชั้นที่ปูพื้น', 'fTube');
      const T = members.reduce((a, m, i) => m.type === 'standard' ? Math.max(a, env[i].Nt / GF) : a, 0); rule('หมุดเสียบและหมุดกันยก', '3.1.2(6)(7)', 0, T > 0.02 ? `มีแรงดึงในเสา ${f2(T)} kN ต้องใส่หมุดล็อกกันยกที่รอยต่อโครง` : 'ไม่มีแรงดึงในเสา ใช้หมุดเสียบต่อโครงทุกจุด', 'fPin');
      if (Math.abs(c.width - 1.219) > 0.03 || Math.abs(c.lift - 1.7) > 0.05 || Math.abs(c.t - 2.3) > 0.05) rule('โครงต่างจากตาราง ค1', 'ตาราง ค1', 1.5, 'ตาราง ค1 ใช้กับโครง 1.219 × 1.70 m หนา 2.3 mm ต้องกรอกค่าที่ยอมให้จากผู้ผลิต', 'fTab', W); }
    else if (!M.air) rule('คานชั้นล่างสุดเหนือแผ่นรองเสา', '3.2', upTo(c.footH, 0.45), `${f2(c.footH)} m ต้องไม่เกิน 0.45 m`, 'foot');
    if (br) { rule('ระยะยื่นแผ่นไม้พ้นเท้าแขน', '3.3', c.over < 0.15 - EPS ? 0.15 / Math.max(c.over, 0.01) : c.over / 0.25, `${f2(c.over)} m ต้องอยู่ระหว่าง 0.15–0.25 m`, 'over'); rule('ความกว้างพื้นเท้าแขน', '3.3.1', atLeast(c.width, 0.675), `${f2(c.width)} m ควรไม่น้อยกว่า 0.675 m`, 'brW', W); rule('ประเภทน้ำหนักบรรทุก', '3.3.1', must(c.duty === 'light'), 'เท้าแขนติดผิวโครงสร้างควรใช้กับน้ำหนักแบบเบา', 'brDuty', W);
      const a5 = 4.3e-4, i5 = 7.8e-8; rule('หน้าตัดเท้าแขนเทียบเหล็กฉาก 45×45×5', '3.3.1', Math.max(a5 / M.sec.A, i5 / M.sec.I), `ท่อ A = ${f2(M.sec.A * 1e4)} cm² (≥ 4.30), I = ${f2(M.sec.I * 1e8)} cm⁴ (≥ 7.8)`, 'brSec', W); }
    if (hg) { const k = Math.min(...sup0(M).map(n => members.filter(m => (m.type === 'standard' || m.type === 'wire') && (m.a === n || m.b === n)).length)); rule(wr ? 'สลิงครบทุกจุดแขวน' : 'ท่อแขวนครบทุกจุด', '4.6', must(k > 0), k > 0 ? 'มีครบทุกจุดแขวน' : 'มีจุดแขวนที่ไม่มีท่อหรือสลิง', 'hgAll'); }
    if (M.cuts.of[0].length) { const mxp = Math.max(...M.cuts.of.flatMap(o => [...o, M.cuts.top].map((y, q) => y - (q ? o[q - 1] : 0)))); rule('ความยาวท่อนเสา', '6.14(2)', upTo(mxp, 4), `ท่อนยาวสุด ${f2(mxp)} m ควรไม่เกิน 4.00 m`, 'stdL', W);
      if (c.joint === 'tf') rule('รอยต่อเสาข้างเคียงไม่อยู่ระดับเดียวกัน', '3.2(3)(ก)(ข)', must(!M.cuts.same), M.cuts.same ? 'บางชั้นมีรอยต่อตรงกับเสาข้างเคียง' : 'สลับชั้นกันครบ อยู่ห่างคาน 0.30 m', 'splS'); }
    if (M.bcuts.runs.some(r => r.cuts.length)) { rule('รอยต่อคานข้างเคียงไม่อยู่ช่วงเสาเดียวกัน', '3.2(3)(ค)', must(!M.bcuts.same), M.bcuts.same ? `ตรงช่วงกัน ${M.bcuts.same} คู่` : 'สลับช่วงเสากันครบ', 'splD');
      rule('รอยต่อคานไม่อยู่ช่วงเสาสุดท้าย', 'รายการตรวจ 5.12', must(!M.bcuts.end), M.bcuts.end ? `อยู่ช่วงริม ${M.bcuts.end} แนว` : 'ไม่มีรอยต่อในช่วงริม', 'splE', W); }
    if (!M.air) rule('ความหนาแผ่นไม้รองฐาน', '4.5', atLeast(c.soleT, 25), `${c.soleT} mm ต้องไม่น้อยกว่า 25 mm`, 'soleT');
    if (!br && !gd && !(wr && c.lifts < 2)) { const lvls = new Set(members.filter(m => m.type === 'brace').map(m => m.j)), miss = []; for (let j = hg ? 2 : 1; j <= c.lifts + (hg && !wr ? 1 : 0); j++) if (!lvls.has(j)) miss.push(j);
    rule(hg ? 'ค้ำยันทแยงต่อเนื่องถึงระดับแขวน' : 'ค้ำยันทแยงต่อเนื่องจากฐานถึงยอด', '4.8', must(!miss.length), miss.length ? `ไม่มีค้ำยันที่ชั้น ${miss.join(', ')}` : 'มีครบทุกชั้น', 'diag'); }
    const slim = H / B;
    if (wr && c.type === 'hang') rule('ค้ำยันแนวราบของพื้นแขวน', '4.8', must(members.some(m => m.type === 'plan')), 'สลิงไม่รับแรงราบ พื้นต้องมีค้ำยันแนวราบถ่ายแรงไปจุดรั้ง', 'planTie');
    if (ties.length && !wr) {
      const tl = [...new Set(ties.map(t => M.nodes[t.n].j))].sort((a, b) => a - b), pl = new Set(members.filter(m => m.type === 'plan').map(m => m.j)), no = tl.filter(j => !pl.has(j));
      rule('ค้ำยันแนวราบที่ระดับจุดยึด', '4.6.1.1(4)', must(!no.length), no.length ? `ขาดที่ชั้น ${no.join(', ')}` : 'มีทุกระดับที่ยึด', 'planTie');
      if (!sh) { const g = tl.reduce((a, j, i) => Math.max(a, M.ys[j] - (i ? M.ys[tl[i - 1]] : 0)), 0); rule('ระยะจุดยึดแนวตั้ง', '4.6.1.1(1)', upTo(g, 3 * B), `${f2(g)} m โดยทั่วไปทุก 3 เท่าของความกว้าง = ${f2(3 * B)} m (วิศวกรกำหนดเป็นอย่างอื่นได้)`, 'tieGapV', W); rule('ระยะจุดยึดแนวราบ', '4.6.1.1(1)', upTo(c.tieH, 3), `ทุก ${c.tieH} ช่วงเสา โดยทั่วไปทุก 3 ช่วง (วิศวกรกำหนดเป็นอย่างอื่นได้)`, 'tieGapH', W); }
    } else if (!M.air) {
      rule('ความสูงต่อความกว้างฐาน', '4.6.2', upTo(slim, 3), `${f2(H)}/${f2(B)} = ${slim.toFixed(2)} ต้องไม่เกิน 3${c.type === 'tied' || c.type === 'ring' || fr ? ' เมื่อไม่มีจุดยึด' : ''}`, 'slim');
      if (c.type === 'tower' && c.mobile) rule('หอล้อเลื่อน ขณะเคลื่อนที่โดยมีคนอยู่บน', '3.4', upTo(slim, 2), `H/B = ${slim.toFixed(2)} ต้องไม่เกิน 2 พื้นเอียงไม่เกิน 3° และล็อกล้อเมื่อทำงาน`, 'ride', W);
    }
    if (c.type === 'tied') { const zs = [...new Set(members.filter(m => m.type === 'brace' && m.id.startsWith('BZ')).map(m => m.i))].sort((a, b) => a - b), g = zs.length ? Math.max(zs[0], M.nx - zs[zs.length - 1], ...zs.slice(1).map((v, i) => v - zs[i])) : 99; rule('ค้ำยันด้านขวางภายใน', '3.2 (รูปที่ 8)', upTo(g, 3), g > 90 ? 'ไม่มีค้ำยันด้านขวาง' : `ห่างกันมากสุด ${g} ช่วง ตามรูปตัวอย่างทุก 3 ช่วง`, 'inner', W); }
    if (!sh) {
      const w = c.type === 'tied' || c.type === 'ring' || fr || br || gd ? c.width : Math.min(...M.cells.map(e => Math.min(e.dx, e.dz)));
      rule('ความกว้างพื้นทำงาน', '4.11', atLeast(w, 0.45), `${f2(w)} m ต้องไม่น้อยกว่า 0.45 m`, 'wide');
      const p = len(m => m.rail); rule('ระยะเสาราวกันตก', '4.12', upTo(p, 3), `${f2(p)} m ต้องไม่เกิน 3.00 m`, 'railBay');
      rule('ความสูงราวกันตกบน', '4.12', c.hRail < 0.9 - EPS ? 0.9 / c.hRail : c.hRail / 1.1, `${f2(c.hRail)} m ต้องอยู่ระหว่าง 0.90–1.10 m ราวกลางที่กึ่งกลาง แผ่นกันของตกสูงอย่างน้อย 0.15 m`, 'hRail');
      if (c.type === 'tied') rule('ช่องว่างถึงอาคาร', '4.12', upTo(c.gap, 0.225), `${f2(c.gap)} m ถ้าเกิน 0.225 m ต้องติดราวกันตกด้านอาคารด้วย (แบบจำลองไม่ได้ใส่ราวด้านนี้)`, 'gap', W);
      if (!M.way && !sh && !gd) rule('ทางขึ้นลง', '4.13', c.access === 'none' ? 1.5 : 0, c.access === 'none' ? 'ไม่ได้ใส่บันไดในแบบ ต้องมีทางขึ้นลงอื่นที่ปลอดภัย' : 'พื้นชั้นเดียว ขึ้นลงจากโครงสร้างหลัก ต้องจัดทางเข้าที่ปลอดภัย', 'land', W);
      if (M.way) { const w = M.way, h = Math.max(...w.fl.map(q => q.h)), cat = w.type === 'cat', sl = Math.max(...w.fl.map(q => q.h / Math.max(q.run, 1e-3))), all = w.fl.reduce((a, q) => a + q.h, 0), H1 = Math.min(...w.fl.map(q => q.hole[1] - q.hole[0])), law = { ref: 'กฎกระทรวงแรงงาน (ตกจากที่สูง) 2564 ข้อ 12–13, ประกาศกรมสวัสดิการฯ 2564 ข้อ 23(2)' };
        rule('ระยะชานพักบันได', '4.13.2(5)', upTo(h, 6), `สูงสุดช่วงละ ${f2(h)} m ต้องไม่เกิน 6.00 m, ชานพักปูพื้น ${w.land.length} ชั้น มีราวกันตกรอบ`, 'land');
        rule('ความลาดบันได', '4.13.2(1), รูปที่ 22', cat || w.fl.some(q => q.tight || q.over) ? 1.5 : sl > 6 + EPS ? sl / 6 : 0, cat ? 'ต้องอยู่ระหว่าง 1:4 ถึง 1:6 บันไดลิงตั้งฉากจัดว่าชันเกินไป ต้องได้รับอนุมัติเป็นกรณี' : w.fl.some(q => q.tight) ? 'ช่วงเสาสั้นเกินไปสำหรับบันไดพาด ให้เพิ่มช่วงเสาหรือลดระยะชานพัก' : w.fl.some(q => q.over) ? 'ตีนบันไดอยู่เหนือช่องเปิดของช่วงล่าง ให้เพิ่มความกว้างช่องบันไดเป็นอย่างน้อย 1.06 m เพื่อวางบันไดสลับข้าง' : `1:${sl.toFixed(1)} ต้องอยู่ระหว่าง 1:4 ถึง 1:6 ยื่นเหนือชานพัก 0.95 m (≥ 0.90 m)`, 'lad', W);
        rule(cat ? 'โกร่งและขั้นบันไดลิง (กฎหมาย)' : 'มุมและขั้นบันไดพาด (กฎหมาย)', '', cat ? 0 : sl > STEEP + EPS ? 1.5 : 0, cat ? `ขึ้นรวม ${f2(all)} m ช่วงที่สูงตั้งแต่ 3 m ใส่โกร่งเริ่มที่ 2.20 m (กฎหมายบังคับเมื่อสูงเกิน 6 m) ขั้นห่าง ≤ 0.30 m ยึดกับนั่งร้าน` : `มุม ${(Math.atan(sl) * 180 / Math.PI).toFixed(0)}° เกณฑ์ 75° หรือ 1:4 กว้าง 0.40 m (≥ 0.30 m) ขั้นห่าง ≤ 0.30 m ยึดกันลื่นไถล`, 'ladL', { ...law, warn: true });
        rule('ช่องเปิดบันไดบนพื้น', '4.13.2(6)', 0.6 / H1, `ยาว ${f2(H1)} m (≥ 0.60 m) มีฝาปิดหรือราวกั้น`, 'hole', W); }
    } else {
      rule('น้ำหนักบรรทุกระหว่างก่อสร้าง', '5.2.1(4)', atLeast(c.qCon, 1.471), `${c.qCon} kN/m² ต้องไม่น้อยกว่า 1.471 kN/m²`, 'qCon');
      rule('ความหนาหน้าตัดกลวง', '5.3(2)', atLeast(c.t, 3.2), `${c.t} mm ควรไม่น้อยกว่า 3.2 mm`, 'thk', W);
      rule('ระยะยื่นปลายเสา', '5.5(2)', c.uExt / 0.3, `${f2(c.uExt)} m ตั้งแต่ 0.30 m ควรมีคานและค้ำยันที่ปลายเสา`, 'ext', W);
      if (H >= 4 - EPS) { rule('โครงค้ำยันสูงตั้งแต่ 4 m: ระยะคานแนวราบ', '6.2(14)', upTo(Math.max(c.bay, c.bayZ), 2), `H = ${f2(Math.max(c.bay, c.bayZ))} m ต้องไม่เกิน 2.00 m`, 'shH'); rule('โครงค้ำยันสูงตั้งแต่ 4 m: ระยะคานแนวดิ่ง', '6.2(14)', upTo(lv, 2), `V = ${f2(lv)} m ต้องไม่เกิน 2.00 m`, 'shV'); rule('โครงค้ำยันสูงตั้งแต่ 4 m: ยึดกับโครงสร้างหลัก', '6.2(14)', must(ties.length), ties.length ? `${ties.length} จุด` : 'ยังไม่มีจุดยึด', 'shTie'); }
    }
    if (sh) { const L = { ref: 'กฎกระทรวงแรงงาน (นั่งร้านและค้ำยัน) 2564 ข้อ 13' }, LR = n => ({ ref: L.ref + n });
      rule('จุดครากเหล็กค้ำยัน (กฎหมาย)', '', atLeast(c.fy, 235), `fy ${c.fy} MPa ต้องไม่น้อยกว่า 2,400 กก./ตร.ซม. (ปัดเป็น 235 MPa)`, 'lawFy', LR('(3)'));
      rule('ค่าความปลอดภัยเหล็กค้ำยัน (กฎหมาย)', '', 2 / GF, `โปรแกรมคูณแรงใช้งานด้วย ${GF.toFixed(1)} ต้องไม่น้อยกว่า 2`, 'lawSF', LR('(1)(3)'));
      rule('ยึดโยงหรือตรึงค้ำยัน (กฎหมาย)', '', must(ties.length || c.ballast > 0), ties.length ? `ยึดกับสิ่งก่อสร้าง ${ties.length} จุด` : c.ballast > 0 ? 'ใช้น้ำหนักถ่วง/สมอที่ฐาน ต้องตรึงกับพื้นให้มั่นคง' : 'ยังไม่มีจุดยึดหรือสมอที่ฐาน', 'shTie', LR('(6)')); }
    if (c.power > 0) rule('ระยะห่างสายไฟฟ้า', '9.3.2, ตาราง ก1', atLeast(c.power, 4), `${f2(c.power)} m นั่งร้านโลหะต้องห่างไม่น้อยกว่า 4.00 m`, 'power');
  }

  function autoDesign(cfg, tick) {
    let c = { ...DEFAULTS, ...cfg }; const log = []; let r;
    const canTie = () => c.type === 'tied' || c.type === 'ring' || c.type === 'shore' || c.type === 'frame', set = (k, v, t) => () => { if (c[k] === v) return false; c[k] = v; return t; };
    const fixBay = () => { const L = c.nx * c.bay; if (c.type === 'tied' || c.type === 'birdcage' || c.type === 'shore' || c.type === 'hang' || c.type === 'bracket' || c.type === 'frame') { const grid = c.type === 'shore' || c.type === 'hang'; if (grid && c.bayZ > c.bay && c.bayZ > 0.9) { const D = c.nz * c.bayZ; c.nz++; c.bayZ = +(D / c.nz).toFixed(3); return `ลดช่วงเสาตามขวางเป็น ${c.bayZ.toFixed(2)} m`; } if ((grid || c.type === 'bracket') && c.bay > 0.9) { c.nx++; c.bay = +(L / c.nx).toFixed(3); return `ลดช่วงเสาเป็น ${c.bay.toFixed(2)} m`; } if (c.bay <= 1.2) return false; const b = c.bay > 2.4 ? 2.4 : c.bay > 2.1 ? 2.1 : c.bay > 1.8 ? 1.8 : c.bay > 1.5 ? 1.5 : 1.2; c.nx = Math.ceil(L / b - 1e-9); c.bay = +(L / c.nx).toFixed(3); } else if (c.type === 'ring') { if (c.bay <= 1.2) return false; c.bay = +(c.bay - 0.3).toFixed(2); } else return false; return `ลดช่วงเสาเป็น ${c.bay.toFixed(2)} m`; };
    const tie = () => { if (!canTie()) return false; if (c.tieV <= 0) { c.tieV = 2; return 'เพิ่มจุดยึดทุก 2 ชั้น'; } if (c.tieH > 1) { c.tieH--; return `ถี่จุดยึดแนวนอนเป็นทุก ${c.tieH} เสา`; } if (c.tieV > 1) { c.tieV--; return `ถี่จุดยึดแนวตั้งเป็นทุก ${c.tieV} ชั้น`; } if (c.tieSWL < 12.2) { c.tieSWL = 12.2; return 'ใช้ tie รับแรงสูง SWL 12.2 kN (ต้องทดสอบ pull-out ยืนยัน)'; } return false; };
    const tieX = () => { if (c.tieX || !canTie()) return false; c.tieX = true; return 'ใช้ tie ที่รับแรงได้ทั้งตั้งฉากและขนานผนัง'; };
    const brace = () => { if (c.planEvery !== 1) { c.planEvery = c.planEvery === 0 ? 2 : 1; return `ค้ำยันแนวราบทุก ${c.planEvery} ชั้น`; } if (c.type === 'frame' || c.type === 'bracket') return false; if (c.braceEvery > 1 || c.braceEvery === 0) { c.braceEvery = c.braceEvery ? Math.max(1, Math.floor(c.braceEvery / 2)) : 4; return `ค้ำยันทแยงทุก ${c.braceEvery} ช่วง`; } if (c.type === 'tied' && c.zBraceEvery !== 1) { c.zBraceEvery = 1; return 'ค้ำยันด้านขวางทุกแนวเสา'; } return false; };
    const lift = () => { if (c.lift <= 1.5 || ['hang', 'bracket', 'frame'].includes(c.type)) return false; const H = c.lift1 + (c.lifts - 1) * c.lift, was = c.decks.map(j => c.lifts - j); c.lift = 1.5; c.lift1 = Math.min(c.lift1, 1.5); c.lifts = Math.ceil((H - c.lift1) / 1.5 - 1e-9) + 1; c.decks = was.map(j => c.lifts - j).filter(j => j > 0); return 'ลดความสูงชั้นเป็น 1.50 m (ตรวจ headroom อีกครั้ง)'; };
    const plank = () => { if (c.nInt >= 4 || c.type === 'bracket' || c.type === 'frame') return false; c.nInt++; return `เพิ่มคานรับพื้นเป็น ${c.nInt} ตัวต่อช่วง`; };
    const bal = r => { const need = Math.max(0, ...r.bMin.map(v => -v)), o = r.checks.find(x => x.key === 'ot'); let b = Math.ceil(need * 1.05 * 2) / 2; if (o && o.u > 1) b = Math.max(b, c.ballast + 1); if (b <= c.ballast || b > 25) return false; c.ballast = b; return `น้ำหนักถ่วง/สมอฐาน ${b} kN ต่อขา`; };
    const sole = () => { if (c.soleA >= 0.5) return false; c.soleA = +(c.soleA + 0.05).toFixed(2); return `ขยายแผ่นรองพื้นเป็น ${c.soleA} m²`; };
    for (let it = 0; it < 40; it++) {
      r = analyze({ ...c, _nolaw: true }); if (r.ok && !r.checks.some(x => x.warn && x.u > 1.0005)) break;
      let done;
      if (r.unstable) done = tieX() || brace() || tie();
      else {
        const plan = { land: [set('landH', 6, 'ชานพักบันไดห่างกันไม่เกิน 6 m')], span: [plank, fixBay], local: [plank], guard: [fixBay], ledger: [fixBay], transom: [plank, fixBay], defl: [fixBay], ra: [tieX, tie, fixBay], sw: [tieX, brace, tie], brace: [brace, tie], plan: [brace, tie], standard: [tieX, tie, brace, fixBay, lift], ecc: [tieX, tie, brace, fixBay, lift], splice: [tieX, tie, brace, fixBay, lift], splB: [fixBay], splD: [() => { const v = [5.5, 5, 4.5, 4, 3.5, 3].find(v => v < c.ledL && !build({ ...c, ledL: v }).bcuts.same); if (!v) return false; c.ledL = v; return `ท่อคานยาวไม่เกิน ${v.toFixed(2)} m เพื่อให้สลับรอยต่อได้`; }], stdL: [set('stdL', 4, 'ท่อนเสายาวไม่เกิน 4.00 m')], splS: [() => { const v = [4, 3.5, 3].find(v => v < c.stdL && !build({ ...c, stdL: v }).cuts.same); if (!v) return false; c.stdL = v; return `ท่อนเสายาวไม่เกิน ${v.toFixed(2)} m เพื่อให้สลับรอยต่อได้`; }], sway: [tieX, tie, brace, lift], tie: [tie, () => c.type === 'hang' && fixBay()], base: [sole, fixBay], up: [tieX, () => bal(r), brace, tie], ot: [() => bal(r)],
          hang: [() => { if (c.hanger === 'wire') return false; if (c.braceEvery === 1 || !(c.lifts > 1)) return false; c.braceEvery = 1; return 'ค้ำยันทแยงทุก 1 ช่วง (กระจายแรงลมสู่จุดแขวน)'; }, fixBay], anch: [() => { if (c.brD >= 1.5) return false; c.brD = +(c.brD + 0.2).toFixed(2); return `เพิ่มความลึกเท้าแขนเป็น ${c.brD.toFixed(2)} m`; }, fixBay], fcap: [fixBay], cw: [() => { const n = Math.ceil(Math.max(c.sfRig, 1.5 * c.stallK) * c.hoistWLL * c.obA / c.obB * 4) / 4; if (n <= c.cwW || n > 25) return false; c.cwW = n; return `น้ำหนักถ่วง ${n} kN ต่อคานแขวน`; }], obeam: [() => { if (c.obT < 8) { c.obT++; return `คานแขวนหนา ${c.obT} mm`; } if (c.obH < 200) { c.obH += 25; return `คานแขวน ${c.obH} mm`; } return false; }], oba: [() => { const a = Math.ceil((c.width / 2 + c.gap + 0.2) * 20) / 20; if (a <= c.obA || a > 2) return false; c.obA = a; return `คานแขวนยื่น ${a} m`; }],
          hoist: [() => { const n = [5, 6.3, 8, 10].find(v => v > c.hoistWLL + 1e-6); if (!n) return false; c.hoistWLL = n; return `ใช้รอกพิกัด ${n} kN`; }], rope: [() => { const n = [[8, 37.4], [9, 47.3], [10, 58.4], [12, 84.1]].find(v => v[1] > c.ropeMBL); if (!n) return false; [c.ropeD, c.ropeMBL] = n; return `ใช้สลิง ${n[0]} mm แรงขาด ${n[1]} kN (รอกต้องรองรับขนาดนี้)`; }, () => { if (c.type !== 'hang') return false; return fixBay(); }], pin: [tieX, tie, fixBay], over: [set('over', 0.2, 'แผ่นไม้ยื่นพ้นเท้าแขน 0.20 m')], brW: [() => { if (c.width >= 0.675) return false; c.width = 0.7; return 'กว้าง 0.70 m'; }], brSec: [set('t', 3.2, 'ท่อหนา 3.2 mm')], first: [set('lift1', 1.7, 'โครงชั้นแรกสูง 1.70 m')],
          fy: [set('fy', 275, 'ใช้ท่อเหล็ก fy ≥ 275 MPa')], plank: [plank, () => { const n = [32, 38, 50, 63].find(t => t > c.plankT); if (!n) return false; c.plankT = n; return `ใช้แผ่นไม้หนา ${n} mm`; }], post: [set('hRail', 0.9, 'ราวกันตกสูง 0.90 m'), () => { if (c.fy >= 355) return false; c.fy = c.fy < 275 ? 275 : 355; return `ใช้ท่อเหล็ก fy ${c.fy} MPa`; }],
          bcap: [fixBay], head: [() => { if (c.uExt <= 0.15) return false; c.uExt = +Math.max(0.15, c.uExt - 0.1).toFixed(2); return `ลดระยะยื่นปลายเสาเป็น ${c.uExt} m`; }, fixBay], foot: [set('footH', 0.2, 'คานชั้นล่างสุดที่ 0.20 m')], soleT: [set('soleT', 50, 'แผ่นไม้รองฐานหนา 50 mm')], diag: [() => { if (c.braceEvery) return false; c.braceEvery = 4; return 'ใส่ค้ำยันทแยงทุก 4 ช่วง'; }], planTie: [set('planEvery', 1, 'ค้ำยันแนวราบทุกชั้น')],
          tieGapV: [() => { if (c.tieV <= 1) return false; c.tieV--; return `จุดยึดแนวตั้งทุก ${c.tieV} ชั้น`; }], tieGapH: [set('tieH', 3, 'จุดยึดแนวราบทุก 3 เสา')], slim: [() => canTie() ? tie() : c.type === 'tower' && c.width < 3.5 && (c.width = c.bay = Math.min(3.5, Math.ceil((c.lift1 + (c.lifts - 1) * c.lift) / 3 * 20) / 20), `ขยายฐานหอเป็น ${c.width} m`)], inner: [set('zBraceEvery', 3, 'ค้ำยันด้านขวางทุก 3 แนวเสา')], railBay: [fixBay], hRail: [set('hRail', 1, 'ราวกันตกสูง 1.00 m')],
          qCon: [set('qCon', 1.471, 'น้ำหนักระหว่างก่อสร้าง 1.471 kN/m²')], thk: [set('t', 3.2, 'ท่อหนา 3.2 mm')], ext: [set('uExt', 0.25, 'ระยะยื่นปลายเสา 0.25 m')], shH: [fixBay], shV: [lift], shTie: [tie] };
        for (const w of r.checks.filter(x => x.u > 1.0005).sort((a, b) => !!a.warn - !!b.warn || b.u - a.u)) {
          for (const f of plan[w.key] || []) if ((done = f())) break;
          if (done) { done = `${w.name} ${w.rule || w.u > 9 ? 'ไม่ผ่าน' : (w.u * 100).toFixed(0) + '%'} → ${done}`; break; }
        }
      }
      if (!done) break; log.push(done); if (tick) tick(done);
    }
    const out = {}; for (const k in cfg) out[k] = c[k]; for (const k in DEFAULTS) out[k] = c[k];
    return { cfg: out, log, ok: r.ok };
  }
  return { legPat, way, DEFAULTS, CLASSES, DUTY, PLANK, ALLOW, CONC, TERRAIN, allow, live, build, analyze, autoDesign, section, qp, _t: { frame, factor, solve, buckling, equiv }, pack };
}
if (typeof module !== 'undefined') module.exports = ENGINE;
