/* Nong ENGY as a person of true size beside the scaffold: 1.80 m from the soles to the top of the hair, so the picture
   can be read at human scale. Built from lofts and painted canvases, jointed, and moved by small poses.
   He stands in the scene itself, not in the group that draw3 throws away. A = what app.js lends. */
'use strict';
const ENGY3 = (T3, o, A) => {
  const TALL = 1.8, FLOOR = -0.045, D = Math.PI / 180, { sin, cos, PI, max, min, abs } = Math, clamp = (v, a, b) => min(b, max(a, v));
  const YEL = '#ffc90e', ORA = '#e88b12', BLU = '#17408f', RED = '#e5303a', INK = '#17181c', GRY = '#a9b4c6', DGR = '#33343a', WHI = '#ffffff', SKIN = '#fee6cf';
  const lin = c => new T3.Color(c).convertSRGBToLinear(), mats = {}, mat = c => mats[c] ??= new T3.MeshStandardMaterial({ color: lin(c), roughness: 0.5, metalness: 0.05 });
  const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.lineJoin = x.lineCap = 'round'; f(x, w, h); const t = new T3.CanvasTexture(c); t.encoding = T3.sRGBEncoding; t.anisotropy = 4; return t; };
  const skin = t => new T3.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0.05 });
  const poly = (x, P, fill, line, w = 3) => { x.beginPath(); P.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.closePath(); if (fill) { x.fillStyle = fill; x.fill(); } if (line) { x.strokeStyle = line; x.lineWidth = w; x.stroke(); } };
  // rings [y, rx, rz, z, p]: superellipses stacked from top to bottom. part: 0 all round (u = 0.5 in front), 1 front half, 2 back half, with the picture laid on flat from the front
  function loft(R, part = 0, n = 32, k = 4) {
    const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), Q = [], full = R.map(r => [r[0], r[1], r[2], r[3] || 0, r[4] || 2]);
    for (let i = 0; i < full.length - 1; i++) for (let s = 0; s < k; s++) Q.push(full[i].map((v, c) => { const w = cr((full[i - 1] || full[i])[c], v, full[i + 1][c], (full[i + 2] || full[i + 1])[c], s / k); return c === 1 || c === 2 ? max(w, 0) : w; })); Q.push(full[full.length - 1]);
    const rows = [[Q[0][0], 0, 0, Q[0][3], 2], ...Q, [Q[Q.length - 1][0], 0, 0, Q[Q.length - 1][3], 2]], P = [], U = [], I = [], W = max(...Q.map(q => q[1])), y0 = Q[Q.length - 1][0], y1 = Q[0][0];
    for (const [y, rx, rz, oz, p] of rows) for (let i = 0; i <= n; i++) { const u = part === 1 ? 0.25 + i / n / 2 : part === 2 ? 0.75 + i / n / 2 : i / n, a = 2 * PI * u, s = -sin(a), c = -cos(a), e = 2 / p, x = rx * Math.sign(s) * abs(s) ** e; P.push(x, y, oz + rz * Math.sign(c) * abs(c) ** e); U.push(part ? 0.5 + x / W / 2 : u, (y - y0) / (y1 - y0)); }
    for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    if (!part) { const N = g.attributes.normal; for (let r = 0; r < rows.length; r++) { const a = r * (n + 1), b = a + n, v = new T3.Vector3().fromBufferAttribute(N, a).add(new T3.Vector3().fromBufferAttribute(N, b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); } }
    return g; }
  const solid = [], add = (to, geo, m, x = 0, y = 0, z = 0) => { const e = new T3.Mesh(geo, typeof m === 'string' ? mat(m) : m); e.position.set(x, y, z); e.castShadow = e.receiveShadow = true; to.add(e); solid.push(e); return e; }, joint = (to, x = 0, y = 0, z = 0) => { const g = new T3.Group(); g.position.set(x, y, z); to.add(g); return g; };
  const ball = (rx, ry, rz) => new T3.SphereGeometry(1, 24, 16).scale(rx, ry, rz);

  /* ---------- painted parts; the face is drawn in the pixels of the mascot picture ---------- */
  const eye = (x, X, Y, px, py) => { x.fillStyle = WHI; x.strokeStyle = INK; x.lineWidth = 4; x.beginPath(); x.ellipse(X, Y, 52, 54, 0, 0, 7); x.fill(); x.stroke(); x.fillStyle = INK; x.beginPath(); x.arc(px, py, 27, 0, 7); x.fill(); x.fillStyle = WHI; x.beginPath(); x.arc(px + 7, py - 10, 8, 0, 7); x.fill(); };
  const face = (shut, open) => paint(512, 512, x => {
    x.scale(512 / 320, 512 / 304); x.translate(-105, -110); x.fillStyle = YEL; x.fillRect(100, 100, 340, 330); x.fillStyle = WHI; x.beginPath(); x.moveTo(90, 90); x.lineTo(440, 90); x.lineTo(440, 205); x.quadraticCurveTo(400, 150, 265, 150); x.quadraticCurveTo(130, 150, 90, 205); x.fill();
    x.fillStyle = ORA; x.beginPath(); x.moveTo(100, 300); x.quadraticCurveTo(130, 360, 172, 372); x.lineTo(176, 430); x.lineTo(100, 430); x.moveTo(430, 300); x.quadraticCurveTo(400, 360, 368, 372); x.lineTo(364, 430); x.lineTo(430, 430); x.fill();
    x.beginPath(); x.moveTo(172, 163); x.bezierCurveTo(120, 170, 108, 230, 120, 268); x.quadraticCurveTo(135, 312, 164, 328); x.lineTo(176, 430); x.lineTo(366, 430); x.lineTo(369, 328); x.quadraticCurveTo(402, 310, 413, 268); x.bezierCurveTo(424, 225, 414, 170, 362, 163); x.closePath(); x.fillStyle = SKIN; x.fill(); x.strokeStyle = INK; x.lineWidth = 3; x.stroke();
    x.fillStyle = INK; for (const [X, s] of [[174, -1], [356, 1]]) { x.beginPath(); x.moveTo(X - 28, 192 + (s > 0 ? -4 : 6)); x.quadraticCurveTo(X, 158, X + 28, 192 + (s > 0 ? 6 : -4)); x.quadraticCurveTo(X, 178, X - 28, 192 + (s > 0 ? -4 : 6)); x.fill(); }
    if (shut) { x.strokeStyle = INK; x.lineWidth = 8; for (const X of [188, 341]) { x.beginPath(); x.moveTo(X - 40, 284); x.quadraticCurveTo(X, 236, X + 40, 284); x.stroke(); } } else { eye(x, 188, 272, 207, 277); eye(x, 340, 272, 326, 277); }
    x.strokeStyle = INK; x.lineWidth = 3.5; x.beginPath(); if (open) { x.moveTo(228, 338); x.quadraticCurveTo(265, 346, 302, 338); x.quadraticCurveTo(300, 394, 264, 394); x.quadraticCurveTo(230, 394, 228, 338); x.fillStyle = '#7d1622'; x.fill(); x.save(); x.clip(); x.fillStyle = '#e8717a'; x.beginPath(); x.ellipse(264, 392, 24, 16, 0, 0, 7); x.fill(); x.restore(); x.beginPath(); x.moveTo(228, 338); x.quadraticCurveTo(265, 346, 302, 338); x.quadraticCurveTo(300, 394, 264, 394); x.quadraticCurveTo(230, 394, 228, 338); } else { x.moveTo(236, 343); x.quadraticCurveTo(265, 363, 296, 341); } x.stroke(); });
  const FACE = { smile: face(0, 0), blink: face(1, 0), happy: face(0, 1), laugh: face(1, 1) }, faceM = skin(FACE.smile);
  const back = skin(paint(256, 256, (x, w, h) => { x.fillStyle = YEL; x.fillRect(0, 0, w, h); x.fillStyle = WHI; x.fillRect(0, 0, w, h * 0.52); x.fillStyle = INK; x.fillRect(0, h * 0.52, w, 3); x.beginPath(); x.ellipse(w / 2, h * 0.3, 26, 11, 0, 0, 7); x.fill(); }));
  const chest = paint(512, 512, (x, w, h) => { x.fillStyle = YEL; x.fillRect(0, 0, w, h); x.fillStyle = ORA; x.fillRect(0, h * 0.88, w, h); poly(x, [[116, 80], [396, 80], [352, 345], [160, 345]], WHI, INK, 5); x.fillStyle = INK; for (const X of [75, 437]) { x.beginPath(); x.ellipse(X, 62, 36, 15, X < 256 ? -0.3 : 0.3, 0, 7); x.fill(); } });
  { const i = new Image(); i.onload = () => { const x = chest.image.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 90, 239, 67, 24, 140, 150, 232, 100); chest.needsUpdate = true; if (on) A.render(); }; i.src = ENGY.smile; } // the emblem comes from the picture
  const boot = skin(paint(512, 256, (x, w, h) => { x.fillStyle = YEL; x.fillRect(0, 0, w, h); x.fillStyle = ORA; x.fillRect(0, h * 0.78, w, h); poly(x, [[214, 0], [306, 0], [282, 92], [316, 86], [262, 236], [262, 130], [224, 138]], RED, INK, 4); }));
  const cuff = s => skin(paint(512, 256, (x, w, h) => { x.fillStyle = YEL; x.fillRect(0, 0, w, h); const c = w * (s > 0 ? 0.75 : 0.25), g = x.createLinearGradient(0, 30, 0, h); g.addColorStop(0, '#0d2a63'); g.addColorStop(1, '#2458b8'); poly(x, [[c - 74, 60], [c + 74, 60], [c + 108, 130], [c + 74, 226], [c - 74, 226], [c - 108, 130]], g, INK, 5); x.fillStyle = BLU; x.fillRect(0, 226, w, 30); x.fillStyle = INK; x.fillRect(0, 222, w, 4); }));
  const earM = skin(paint(128, 128, x => { x.fillStyle = RED; x.fillRect(0, 0, 128, 128); x.fillStyle = WHI; x.beginPath(); x.arc(64, 64, 38, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 6; x.stroke(); x.beginPath(); [[30, 64], [44, 42], [56, 88], [68, 40], [80, 88], [98, 60]].forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.stroke(); }));

  /* ---------- body, soles at 0 ---------- */
  const root = new T3.Group(), man = joint(root), hip = joint(man, 0, 0.8), leg = {}, arm = {};
  add(hip, loft([[0.13, 0.135, 0.095, 0, 2.6], [0.06, 0.165, 0.115, 0, 2.8], [-0.02, 0.15, 0.115, 0, 2.6], [-0.09, 0.06, 0.09, 0, 2.2]]), YEL);
  for (const [k, s] of [['L', 1], ['R', -1]]) { const a = leg[k] = joint(hip, s * 0.108), b = a.knee = joint(a, 0, -0.2);
    add(a, loft([[0.02, 0.074, 0.08], [-0.2, 0.068, 0.072]]), GRY); add(b, loft([[0.075, 0.06, 0.065], [0.05, 0.083, 0.09], [-0.09, 0.086, 0.094], [-0.13, 0.076, 0.084]]), YEL);
    add(b, loft([[-0.11, 0.078, 0.088], [-0.2, 0.086, 0.1, 0.005], [-0.33, 0.098, 0.12, 0.015], [-0.46, 0.105, 0.145, 0.035, 2.3], [-0.57, 0.105, 0.16, 0.05, 2.4]]), boot); add(b, loft([[-0.555, 0.108, 0.166, 0.05, 2.4], [-0.595, 0.108, 0.168, 0.05, 2.4], [-0.6, 0.1, 0.16, 0.05, 2.4]]), INK); }
  const waist = joint(hip, 0, 0.1); add(waist, loft([[0.15, 0.13, 0.095, 0, 2.6], [0.03, 0.135, 0.1, 0, 2.6], [-0.01, 0.13, 0.095, 0, 2.6]]), DGR);
  const CH = [[0.365, 0.1, 0.075, 0, 2.6], [0.35, 0.165, 0.105, 0, 2.9], [0.3, 0.198, 0.128, 0.003, 3], [0.22, 0.196, 0.138, 0.008, 3], [0.14, 0.165, 0.125, 0.005, 3], [0.1, 0.145, 0.108, 0, 2.8]]; add(waist, loft(CH, 1), skin(chest)); add(waist, loft(CH, 2), YEL);
  add(waist, loft([[0.34, 0.09, 0.03, 0, 3], [0.31, 0.12, 0.055, 0, 3.4], [0.16, 0.105, 0.055, 0, 3.4], [0.13, 0.08, 0.03, 0, 3]]), WHI, 0, 0, -0.145); add(waist, loft([[0.29, 0.06, 0.02, 0, 3], [0.19, 0.05, 0.02, 0, 3]]), BLU, 0, 0, -0.192);
  add(waist, loft([[0.41, 0.075, 0.075], [0.35, 0.095, 0.085]]), INK);
  const head = joint(waist, 0, 0.4), HD = Array.from({ length: 15 }, (_, i) => { const a = (4 + i * 172 / 14) * D; return [0.17 + 0.192 * cos(a), 0.2 * sin(a) ** 0.92, 0.192 * sin(a) ** 0.92, 0, 2.15]; });
  add(head, loft(HD, 1, 40, 2), faceM); add(head, loft(HD, 2, 40, 2), back);
  for (const s of [1, -1]) { const e = add(head, new T3.CylinderGeometry(0.058, 0.072, 0.05, 28), [mat(RED), earM, mat(RED)], s * 0.212, 0.165, 0); e.rotation.set(0, 0, -s * PI / 2); const r = add(head, new T3.TorusGeometry(0.073, 0.012, 10, 28), YEL, s * 0.19, 0.165, 0); r.rotation.y = PI / 2; }
  add(head, ball(0.121, 0.118, 0.112), YEL, -0.008, 0.362, 0.098);
  { const c = new T3.CatmullRomCurve3([[-0.008, 0.372, 0.1], [0.012, 0.402, 0.03], [0.05, 0.408, -0.05], [0.105, 0.4, -0.115]].map(p => new T3.Vector3(...p))), g = new T3.TubeGeometry(c, 24, 1, 20), P = g.attributes.position, v = new T3.Vector3(), q = new T3.Vector3(); for (let i = 0; i < P.count; i++) { const t = Math.floor(i / 21) / 24, r = 0.108 - 0.058 * t; c.getPointAt(t, q); v.fromBufferAttribute(P, i).sub(q).multiplyScalar(r).add(q); P.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); add(head, g, YEL);
    const s = new T3.Shape([[-0.045, -0.03], [-0.03, 0.035], [0.0, 0.092], [0.235, 0.078], [0.115, 0.048], [0.155, -0.012], [-0.02, -0.05]].map(p => new T3.Vector2(...p))), b = new T3.ExtrudeGeometry(s, { depth: 0.045, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 2 }); b.translate(0, 0, -0.022); add(head, b, YEL, 0.1, 0.392, -0.11).rotation.y = 0.7; }
  for (const [k, s] of [['L', 1], ['R', -1]]) { const a = arm[k] = joint(waist, s * 0.212, 0.285); a.s = s; a.rotation.order = 'ZXY'; add(a, ball(0.056, 0.056, 0.056), GRY); add(a, loft([[0, 0.045, 0.045], [-0.17, 0.04, 0.04]]), GRY);
    const b = a.elbow = joint(a, 0, -0.165); add(b, ball(0.045, 0.045, 0.045), GRY); add(b, new T3.TorusGeometry(0.056, 0.022, 12, 26), YEL, 0, -0.03).rotation.x = PI / 2; add(b, loft([[-0.02, 0.055, 0.058], [-0.06, 0.082, 0.086], [-0.14, 0.098, 0.102], [-0.215, 0.09, 0.094], [-0.235, 0.076, 0.08]]), cuff(s));
    const h = a.hand = joint(b, 0, -0.235); add(h, ball(0.032, 0.058, 0.055), WHI, 0, -0.045); h.fin = [-0.038, -0.013, 0.013, 0.038].map((z, i) => { const q = joint(h, 0, -0.082 + abs(z) * 0.25, z), l = [0.036, 0.042, 0.043, 0.038][i]; q.rotation.x = -z * 5; add(q, ball(0.0155, l * 0.72, 0.0155), WHI, 0, -l * 0.5); const m = q.mid = joint(q, 0, -l); add(m, ball(0.015, l * 0.66, 0.015), WHI, 0, -l * 0.42); return q; }); // the last one, towards the thumb, is the index
    h.scale.setScalar(1.28); const t = h.thumb = joint(h, 0, -0.03, 0.045); add(t, ball(0.017, 0.04, 0.018), WHI, 0, -0.03); }
  man.scale.setScalar(TALL / new T3.Box3().setFromObject(man).max.y);

  /* ---------- the 1.80 m line beside him ---------- */
  const dim = joint(root), dm = new T3.MeshBasicMaterial({ color: lin('#ff6a1a') }), bar = (w, h, y) => { const b = new T3.Mesh(new T3.BoxGeometry(w, h, 0.012), dm); b.position.set(0.5, y, 0); dim.add(b); }; bar(0.012, TALL, TALL / 2); bar(0.14, 0.012, 0.006); bar(0.14, 0.012, TALL - 0.006);
  const tag = new T3.Sprite(new T3.SpriteMaterial({ map: paint(256, 96, x => { x.fillStyle = '#ff6a1a'; x.beginPath(); x.moveTo(24, 4); x.arcTo(252, 4, 252, 92, 24); x.arcTo(252, 92, 4, 92, 24); x.arcTo(4, 92, 4, 4, 24); x.arcTo(4, 4, 252, 4, 24); x.fill(); x.fillStyle = '#1a0c00'; x.font = '700 58px "Google Sans",Sarabun,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('1.80 m', 128, 51); }) })); tag.center.set(0, 0.5); dim.add(tag);

  /* ---------- poses: angles in degrees. arm [forward, outward, twist, elbow], hand [curl of the fingers, curl of the index, thumb], head/body [turn, nod, tilt], leg [forward, knee] ---------- */
  const REST = { L: [4, 13, 0, 22], R: [4, 13, 0, 22], hL: [40, 30, 20], hR: [40, 30, 20], head: [0, 0, 0], body: [0, 0, 0], lL: [0, 0], lR: [0, 0], y: [0], lean: [0], face: 'smile' };
  const wob = (t, f, a) => sin(t * f) * a, MOVES = {
    idle: [6, t => ({ head: [wob(t, 0.7, 14), wob(t, 0.9, 4), 0], L: [4 + wob(t, 1.6, 2), 13, 0, 22 + wob(t, 1.6, 3)], R: [4 - wob(t, 1.6, 2), 13, 0, 22 + wob(t, 1.6, 3)] })],
    wave: [3.6, t => ({ R: [0, 98, 90, 72 + wob(t, 9, 24)], hR: [4, 0, -10], head: [-6, 0, 7], body: [0, 0, 3], face: 'happy' })],
    up: [4.2, t => ({ L: [22, 142, 0, 8], hL: [150, 0, 60], head: [24, -20, 0], body: [8, -3, 0], R: [8, 32, 60, 95], hR: [90, 90, 40], face: 'happy' })],
    fight: [3.4, t => ({ L: [28 + max(0, wob(t, 9, 26)), 14, -28, 128 - max(0, wob(t, 9, 22))], R: [28 + max(0, -wob(t, 9, 26)), 14, -28, 128 - max(0, -wob(t, 9, 22))], hL: [160, 160, 70], hR: [160, 160, 70], y: [abs(wob(t, 9, 0.05))], body: [wob(t, 9, 7), 0, 0], face: 'happy' })],
    jump: [2.2, t => { const u = (t % 1.1) / 1.1, h = max(0, 4 * u * (1 - u)); return { L: [0, 60 + 95 * h, 90, 18], R: [0, 60 + 95 * h, 90, 18], hL: [6, 0, -10], hR: [6, 0, -10], y: [h * 0.34], lL: [6 * h, 30 * h], lR: [14 * h, 55 * h], face: 'laugh' }; }],
    think: [4, t => ({ R: [48, -8, -34, 122], hR: [150, 20, 0], L: [26, 4, -62, 88], hL: [70, 70, 20], head: [-8 + wob(t, 1.4, 5), 8, 8], body: [-4, 2, 0] })],
    look: [4, t => ({ L: [6, 34, 62, 98], R: [6, 34, 62, 98], hL: [110, 110, 30], hR: [110, 110, 30], head: [wob(t, 1.7, 42), -10, 0], body: [wob(t, 1.7, 10), 0, 0] })],
    no: [2, t => ({ head: [wob(t, 10, 26), 4, 0], L: [30, 24, -20, 100], R: [30, 24, -20, 100], hL: [6, 0, -10], hR: [6, 0, -10] })],
    // the three gaits follow the way covered, so that the feet keep pace with it
    walk: [1e9, () => gait(26, 24, 42, 20, 3)], run: [1e9, () => gait(38, 46, 78, 85, 9)],
    climb: [1e9, () => { const s = sin(trot * PI / 0.58); return { L: [118 + 24 * s, 7, -6, 62 - 30 * s], R: [118 - 24 * s, 7, -6, 62 + 30 * s], hL: [120, 120, 70], hR: [120, 120, 70], lL: [50 - 28 * s, 46 - 30 * s], lR: [50 + 28 * s, 46 + 30 * s], head: [0, -12, 0], lean: [slope] }; }],
    held: [1e9, t => ({ L: [0, 74 + wob(t, 11, 9), 40, 24], R: [0, 74 - wob(t, 11, 9), 40, 24], hL: [6, 0, -10], hR: [6, 0, -10], lL: [wob(t, 10, 32), 34 + wob(t, 10, 22)], lR: [-wob(t, 10, 32), 34 - wob(t, 10, 22)], y: [0.14], face: 'happy' })] };
  function gait(f, arms, knee, elbow, lean) { const p = trot * PI / (move === 'run' ? 1.1 : 0.72), s = sin(p), c = cos(p); return { lL: [f * s + lean, 8 + knee * max(0, c)], lR: [-f * s + lean, 8 + knee * max(0, -c)], L: [-arms * s, 10, 0, elbow], R: [arms * s, 10, 0, elbow], body: [6 * s, lean, 0], y: [-0.72 * (1 - cos(f * s * D)) + (move === 'run' ? 0.05 * abs(c) : 0)], face: move === 'run' ? 'happy' : 'smile' }; }
  let trot = 0, slope = 0, trip = null, aim = null, seenM = null, cur = JSON.parse(JSON.stringify(REST)), move = 'idle', t0 = 0, now = 0, bag = [], blink = 3, mine = false, raf = 0, last = 0, gap = 32, slow = 0, drag = 0, lazy = false, on = false;
  const play = m => { move = m; t0 = now; };
  function pose(k) { const t = now - t0, w = { ...REST, ...MOVES[move][1](t) }; for (const n in cur) if (n !== 'face') cur[n] = cur[n].map((v, i) => v + (w[n][i] - v) * k);
    for (const s of ['L', 'R']) { const a = arm[s], [f, out, tw, e] = cur[s], h = cur['h' + s], l = cur['l' + s]; a.rotation.set(-f * D, tw * D * a.s, out * D * a.s); a.elbow.rotation.x = -e * D; a.hand.fin.forEach((q, i) => { const c = (i === 3 ? h[1] : h[0]) * D; q.rotation.z = -a.s * c * 0.55; q.mid.rotation.z = -a.s * c * 0.6; }); a.hand.thumb.rotation.set((-48 + h[2] * 0.4) * D, 0, -a.s * h[2] * 0.6 * D); leg[s].rotation.x = -l[0] * D; leg[s].knee.rotation.x = l[1] * D; }
    head.rotation.set(cur.head[1] * D, cur.head[0] * D, cur.head[2] * D, 'YXZ'); waist.rotation.set(cur.body[1] * D, cur.body[0] * D, cur.body[2] * D); man.position.y = cur.y[0]; man.rotation.x = cur.lean[0] * D; waist.scale.setScalar(1 + (move === 'held' ? 0 : wob(now, 1.6, 0.0035)));
    if (now > blink + 0.13) blink = now + 2 + Math.random() * 3.5; const F = FACE[now > blink && w.face === 'smile' ? 'blink' : w.face]; if (faceM.map !== F) faceM.map = F; }
  const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  function tick(ts) { raf = 0; if (!on || !A.seen() || document.hidden || calm()) return; raf = requestAnimationFrame(tick); const dt = min(ts - last, 600); if (dt < gap) return; last = ts; slow = slow * 0.9 + dt * 0.1; if (slow > 95 && (drag += slow > 300 ? 3 : 1) > 12) lazy = true; else if (slow <= 95) drag = 0; gap = lazy ? 60 : 32; if (lazy && !trip && move === 'idle' && aim == null && now - t0 > 1) { cancelAnimationFrame(raf); raf = 0; return; } // a slow device: he moves only when told to
    now += dt / 1000; if (now - t0 > MOVES[move][0]) { if (move !== 'idle') play('idle'); else { if (!bag.length) bag = ['up', 'wave', 'think', 'fight', 'look', 'jump'].sort(() => Math.random() - 0.5); play(bag.pop()); } } if (trip) advance(dt / 1000); if (aim != null) { let d = aim - root.rotation.y; d = Math.atan2(sin(d), cos(d)); root.rotation.y += d * (1 - Math.exp(-dt / 120)); if (!trip && abs(d) < 0.01) aim = null; } pose(1 - Math.exp(-dt / (trip ? 70 : 110))); const b = o.r.domElement.getBoundingClientRect(); if (b.bottom > 0 && b.top < innerHeight) A.render(); }
  const wake = () => { if (on && !raf && !(lazy && !trip && move === 'idle')) { last = performance.now(); slow = 32; raf = requestAnimationFrame(tick); } }; document.addEventListener('visibilitychange', wake);

  /* ---------- on the way to a clicked point ---------- */
  const goal = new T3.Mesh(new T3.RingGeometry(0.2, 0.3, 32).rotateX(-PI / 2), new T3.MeshBasicMaterial({ color: lin('#ff6a1a'), transparent: true, opacity: 0.9, side: T3.DoubleSide }));
  const halt = () => { trip = null; o.scene.remove(goal); }, len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  function advance(dt) { const l = trip.legs[trip.i], p = l.p, a = p[trip.n], b = p[trip.n + 1]; if (!b) { trip.i++; trip.n = 0; trip.s = 0; if (trip.i >= trip.legs.length) { halt(); play('idle'); aim = o.th; } return; }
    const L = len(a, b), up = l.k === 'climb' && abs(b[1] - a[1]) > 0.5, long = l.k === 'walk' && (l.L ??= p.reduce((q, v, i) => i ? q + len(p[i - 1], v) : 0, 0)) > 9, want = up ? 'climb' : long ? 'run' : 'walk'; if (move !== want) play(want); if (up) slope = l.lean / D;
    const d = dt * (up ? 0.9 : long ? 2.8 : 1.35); trot += up ? d * Math.sign(b[1] - a[1]) : l.k === 'climb' && trip.n === 2 && b[1] > p[0][1] + 0.5 ? -d : d; trip.s += d; const t = L ? min(1, trip.s / L) : 1; root.position.set(...a.map((v, i) => v + (b[i] - v) * t)); if (l.dir) aim = Math.atan2(...l.dir); else if (L > 0.02 && !(l.L < 0.8 && trip.i)) aim = Math.atan2(b[0] - a[0], b[2] - a[2]);
    goal.scale.setScalar(1 + 0.12 * sin(now * 6)); if (t >= 1) { trip.n++; trip.s = max(0, trip.s - L); } }
  function send(q) { const l = trip && trip.legs[trip.i], climbing = l && l.k === 'climb', at = climbing ? l.p[l.p.length - 1] : root.position.toArray(), R = A.route(at, q); if (typeof R === 'string') { if (!trip) play('no'); A.say(R); return; } mine = true; const e = R[R.length - 1].p, z = e[e.length - 1];
    if (calm()) { root.position.set(...z); turn(); return A.render(); } trip = climbing ? { ...trip, legs: [l, ...R], i: 0 } : { legs: R, i: 0, n: 0, s: 0 }; seenM = A.M(); goal.position.set(z[0], z[1] + 0.03, z[2]); o.scene.add(goal); wake(); }

  /* ---------- where he stands ---------- */
  const ray = new T3.Raycaster(), n3 = new T3.Vector3(), slim = m => { const p = m.geometry.parameters || {}; return p.radius ? false : !p.width || min(p.width, p.depth) < 0.15; };
  // the first surface that can be stood on; walls hide what is behind them, tubes, rails and nets do not
  function land() { for (const h of ray.intersectObjects(o.grp.children)) { const m = h.object; if (m.isInstancedMesh || (m.material.transparent && !m.geometry.parameters.radius)) continue; const up = h.face && n3.copy(h.face.normal).transformDirection(m.matrixWorld).y > 0.9; if (m.geometry.type === 'BoxGeometry' && slim(m)) continue; return up ? h.point : null; } return null; }
  const under = (x, y, z) => { let best = null; for (const s of [0, 0.05, -0.05]) { ray.set(new T3.Vector3(x + s, y, z + s), new T3.Vector3(0, -1, 0)); const q = land(); if (q && (!best || q.y > best.y)) best = q.clone(); } return best; }; // three looks, for one may fall between two boards
  const turn = () => { root.rotation.y = o.th; aim = null; };
  function stand() { if (trip) { if (seenM === A.M()) return; halt(); play('idle'); aim = o.th; } o.grp.updateMatrixWorld(true); const p = root.position; if (mine) { const q = under(p.x, p.y + 0.6, p.z); p.y = q ? q.y : FLOOR; return; } const [x, y, z] = A.spot(), q = y ? under(x, y, z) : null; p.set(x, q ? q.y : FLOOR, z); }
  return {
    get on() { return on; }, root, play, get move() { return move; }, step: (m, t) => { now += 1; play(m); now += t; blink = now + 9; pose(1); }, busy: () => !!raf, get lazy() { return lazy; },
    show(v) { if (v === on) return; on = v; if (v) { mine = false; o.scene.add(root); stand(); turn(); pose(1); play('wave'); drag = 0; lazy = false; if (calm()) pose(1); wake(); } else { halt(); o.scene.remove(root); cancelAnimationFrame(raf); raf = 0; } },
    set() { if (on) { stand(); wake(); } }, // after every redraw of the scaffold
    view() { if (!on) return; dim.rotation.y = o.th - root.rotation.y; const d = o.cam.isOrthographicCamera ? o.d : o.cam.position.distanceTo(root.position), h = max(0.13, d * 0.017); tag.scale.set(h * 256 / 96, h, 1); tag.position.set(0.56, TALL / 2, 0); },
    // distance to him along the ray of the pointer, or null
    hit(xy) { if (!on) return null; root.updateMatrixWorld(true); ray.setFromCamera(xy, o.cam); const h = ray.intersectObjects(solid)[0]; return h ? h.distance : null; },
    get trip() { return trip; }, home() { mine = false; }, go(xy, far) { if (!on) return false; ray.setFromCamera(xy, o.cam); const p = land(); if (!p || ray.ray.origin.distanceTo(p) > far) return false; send(p.toArray()); return true; }, send, tick(dt) { now += dt; if (trip) advance(dt); if (aim != null) root.rotation.y = aim; pose(1); },
    poke() { if (trip && trip.legs[trip.i].k === 'climb') return; if (trip) { halt(); aim = o.th; } play(move === 'jump' ? 'wave' : 'jump'); if (!calm()) wake(); },
    hold(v) { halt(); aim = null; play(v ? 'held' : 'wave'); if (!v) turn(); if (calm()) { play('idle'); pose(1); } }, drag(xy) { ray.setFromCamera(xy, o.cam); const p = land(); if (p) { root.position.copy(p); mine = true; } A.render(); }
  };
};
