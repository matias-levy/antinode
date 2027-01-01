{
'use strict';
const E = window.Engine, { M, C, RM, S, Q, TYPES } = E, $ = id => document.getElementById(id), root = document.documentElement, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), TAU = Math.PI * 2;
const byKeys = el => { try { return el.matches(':focus-visible'); } catch { return true; } };      // reached with the keyboard. A Mac from before 2022 does not know the word, and there a click on a key does not count as reaching it
const L = window.Library, field = $('kitname'); let naming = null;      // the player's own kits, and what is going on while one is being named
const calm = matchMedia('(prefers-reduced-motion: reduce)'), KEY = 'nodal-drum-window';      // from its first name, and it stays: it is where people's kits and settings already are
const INKS = {
  pale: { ink: '#141414', rest: '#b1b4b2', screen: '#0c0c0d', edge: '#0c0c0d', lit: '#ffffff', unlit: '#353637', metal: '#f7f7f5', hole: '#232425', rim: '#8f9291', red: '#e02a18', ghost: 'rgba(62,132,206,.72)', a: '#ffffff', b: '#e02a18', c: '#161617', d: '#9da09f', line: '#161617' },
  black: { ink: '#f2f2f0', rest: '#4d5051', screen: '#050505', edge: '#4a4c4e', lit: '#ffffff', unlit: '#333436', metal: '#c3c5c5', hole: '#0c0c0d', rim: '#8b8e8f', red: '#ff3a26', ghost: 'rgba(126,182,234,.78)', a: '#f2f2f0', b: '#ff3a26', c: '#050505', d: '#7c7f80', line: '#7c7f80' }
};
const view = { look: 'pale', fold: false, zoom: 1, tab: 'sound' }; let T = INKS.pale, u = 1, u2 = 1;      // u: screen pixels per pixel at 100%, in the kit and in the settings
let macroAt = 0, learnAt = -1, liveMacros = null, mapKnob = -1;
const mapsOn = () => view.tab === 'maps' || view.tab === 'macros';

/* ---------- Words and numbers ---------- */
const tenths = v => (Math.floor(v * 10 + .5 + 1e-6) / 10).toFixed(1);      // as Kit::words does it for the host. A half is rounded up even if the computer has it as a hair less
const pct = v => Math.round(v * 100) + '%', secs = v => v < .0005 ? 'none' : v < 1 ? Math.round(v * 1000) + ' ms' : tenths(v) + ' s';
const lin = (a, b) => ({ to: x => a + (b - a) * x, from: v => (v - a) / (b - a) }), exp = (a, b) => ({ to: x => a * Math.pow(b / a, x), from: v => Math.log(v / a) / Math.log(b / a) }), pow = (max, p) => ({ to: x => max * Math.pow(x, p), from: v => Math.pow(v / max, 1 / p) });
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], midiName = n => NOTES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 2), note = f => midiName(Math.round(69 + 12 * Math.log2(f / 440)));      // octaves as Ableton counts them: middle C is C3
const drum = w => w.kind === 'drum', type = E.typeOf;
const rowName = w => (type(w) === 'hat' ? (w.sound.open < .15 ? 'Closed hat' : w.sound.open < .6 ? 'Half-open hat' : 'Open hat') : TYPES[w.kind][type(w)].name).toLowerCase();
const rings = w => 6.91 / (drum(w) ? w.model.main.alpha / w.sound.decay : w.model.ring);      // seconds to fade away, before Release
/* Knobs. The word on a block is always a single word. Where that is short for something (close mics, room mics), the display gives the full name. The colour of a knob means the same on every page. cap a, white: what it is, and where it stands. b, red: the hit. c, black: how long and how loud. d, grey: the three that are always there, for the whole kit. */
const SOUND = {
  depth: ['depth', 'a', exp(4, 90), v => v.toFixed(0) + ' cm'], tight: ['tension', 'a', exp(.6, 1.7), pct], muffle: ['damp', 'a', lin(0, 1), pct], snares: ['wires', 'a', lin(0, .8), v => v < .005 ? 'off' : pct(v / .8)],
  thick: ['weight', 'a', exp(.6, 1.7), pct], bell: ['bell', 'a', lin(0, 1.8), v => v < .02 ? 'none' : pct(v)], open: ['openness', 'a', lin(0, 1), v => v < .02 ? 'closed' : v > .98 ? 'open' : pct(v)], tape: ['tape', 'a', lin(0, 1), v => v < .005 ? 'none' : pct(v)], rivets: ['rivets', 'a', lin(0, 1), v => v < .005 ? 'none' : pct(v)],
  force: ['force', 'b', lin(.08, 2), pct], glide: ['drop', 'b', pow(2.5, 1.6), pct], bloom: ['bloom', 'b', pow(2.5, 1.6), pct],
  decay: ['decay', 'c', exp(.1, 8), (v, w) => secs(rings(w))], release: ['release', 'c', null, v => v > 19.5 ? 'rings on' : secs(v)]
};
const ORDER = {      // Row by row: what it is made of (white) with the hit (red) below it, and how long and how loud (black) down the third column. The hit, the times and the level stay put as you move between pieces.
  drum: ['depth', 'tight', 'decay', 'snares', 'muffle', 'release', 'force', 'glide', 'level'], hat: ['thick', 'open', 'decay', 'rivets', 'tape', 'release', 'force', 'bloom', 'level'], cymbal: ['thick', 'bell', 'decay', 'rivets', 'tape', 'release', 'force', 'bloom', 'level']
};
const loud = v => v < .005 ? 'off' : pct(v), WHOLE = {
  volume: ['volume', 'd', lin(0, 1), pct, .8], room: ['reverb', 'd', lin(0, .7), v => v < .002 ? 'off' : pct(v / .7), .18], ring: ['spill', 'd', pow(3, 1.585), v => v < .005 ? 'off' : pct(Math.pow(v / 3, 1 / 1.585)), 0],
  close: ['close mics', 'c', pow(3, 1.585), loud, 1, 'close'], over: ['overheads', 'c', pow(3, 1.585), loud, 1], away: ['room mics', 'c', pow(3, 1.585), loud, 1, 'room'], walls: ['walls', 'a', lin(0, 1), v => v < .12 ? 'curtains' : v < .36 ? 'soft' : v < .64 ? 'panels' : v < .88 ? 'hard' : 'bare brick', .5], ceiling: ['ceiling', 'a', lin(0, 1), () => tenths(E.house.h) + ' m', .5]
};
const OCT = ['160–320 Hz', '320–640 Hz', '640 Hz–1.3 kHz', '1.3–2.5 kHz', '2.5–5 kHz', '5–10 kHz', '10–20 kHz'];

/* ---------- Saving, undo ---------- */
const all = () => ({ ...E.state(), view: { ...view } }), keep = () => { clearTimeout(saving); saving = 0; try { localStorage.setItem(KEY, JSON.stringify(all())); } catch {} };
/* Written down once things have been still for a moment, and at once if the page is about to go. */
let saving = 0; const save = () => { clearTimeout(saving); saving = setTimeout(keep, 400); }, keepNow = () => { if (saving) keep(); };
addEventListener('pagehide', keepNow); document.addEventListener('visibilitychange', () => { if (document.hidden) keepNow(); });
let past = [], future = [], gesture = '';
const turnedByHost = new Map(); let hostTurns = 0;                // in the plugin: what the host has turned, and when. Undo leaves that alone
const snap = () => { const s = E.state(); s.rows.forEach((r, i) => { r.id = Q.rows[i].id; }); return JSON.stringify({ ...s, hostTurns }); };
/* Call before a change. Everything done in one gesture, such as one turn of a knob, is undone together. */
function remember(g = '') { if (g && g === gesture) return; gesture = g; past.push(snap()); if (past.length > 60) past.shift(); future = []; keysOn(); }
function step(from, to) { if (!from.length) return; to.push(snap()); gesture = ''; const back = JSON.parse(from.pop()), old = Q.rows.map(w => ({ t: type(w), vis: w.vis })); for (const t of turnedByHost.values()) if (t.n > back.hostTurns) t.put(back); E.restore(back); mend(); Q.rows.forEach((w, i) => { if (old[i]?.t === type(w)) w.vis = old[i].vis; }); held = null; draw(); save(); }
const touched = () => { Q.edited = true; };      // whatever a saved kit keeps has been changed

/* ---------- Shapes: how far each point of a skin or a cymbal swings ---------- */
const SETS = { drum: M.ZEROS.filter(z => z.m <= 8 && z.j < 14.2).map(z => ({ z, m: z.m, n: z.n, j: z.j })), cymbal: [] };
for (let n = 0; n < 3; n++) for (let m = n ? 0 : 2; m <= 8; m++) if (m + 2 * n < 9) SETS.cymbal.push({ m, n, j: C.shape(m, n).x });
for (const s of SETS.drum) s.tab = Float32Array.from({ length: 201 }, (_, i) => M.besselJ(s.m, s.j * i / 200));
for (const s of SETS.cymbal) { const t = Array.from({ length: 201 }, (_, i) => C.height(s.m, s.n, i / 200)), top = Math.max(...t.map(Math.abs)); s.tab = Float32Array.from(t, v => v / top * .6); }
const shapes = {};
function shapeOf(kind, m, n) {                                   // one pattern on its own, scaled to 1. Cymbals barely move near the middle, so theirs is lifted there to be seen
  const key = kind + m + ',' + n; if (shapes[key]) return shapes[key]; let t;
  if (kind === 'drum') { const j = M.ZEROS.filter(z => z.m === m)[n - 1].j; t = Array.from({ length: 201 }, (_, i) => M.besselJ(m, j * i / 200)); } else t = Array.from({ length: 201 }, (_, i) => C.height(m, n, i / 200));
  const top = Math.max(...t.map(Math.abs)) || 1; return shapes[key] = { m, tab: Float32Array.from(t, v => { v /= top; return kind === 'drum' ? v : Math.sign(v) * Math.pow(Math.abs(v), .35); }) };
}
const octavePattern = (w, i) => { const f = 226 * Math.pow(2, i), n = [0, 0, 1, 1, 2, 3, 5][i]; let m = 2; while (C.pitch(w.model.law, m) < f && m < 200) m += .5; return [clamp(Math.round(m - 4.9 * n), n ? 0 : 2, 60), n]; };
const tabAt = (t, r) => t[Math.min(200, Math.round(r * 200))];
/* The pattern a drum rests on: of four clear ones, the one this hit drives hardest. The rest only count if those are turned down. */
const CLEAR = ['0,2', '1,2', '2,2', '3,1'];
function figure(w, r) {
  if (!drum(w)) return shapeOf('cymbal', r < .5 ? 3 : r < .8 ? 4 : 6, 0);
  let best = null, top = -1; M.MODE_KEYS.forEach(([m, n], i) => { const s = shapeOf('drum', m, n), v = Math.abs(tabAt(s.tab, Math.min(r, .95))) * Math.min(1, w.sound.levels[i]) * (CLEAR.includes(m + ',' + n) ? 1 : .5); if (v > top) { top = v; best = s; } }); return best;
}

/* ---------- Dots ----------
   What moves is put down by dots.js. What keeps still, and the small discs on the knobs, are drawn as shapes. */
const D = window.Dots, { dot, ink } = D, sharp = () => Math.min(devicePixelRatio || 1, 3);
const fit = (cv, w, h, k) => { const s = k * sharp(), W = Math.round(w * s), H = Math.round(h * s); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } const g = cv.getContext('2d'); g.setTransform(s, 0, 0, s, 0, 0); g.clearRect(0, 0, w, h); return g; };
const G57 = { 0: '3E5149453E', 1: '00427F4000', 2: '4261514946', 3: '2141454B31', 4: '1814127F10', 5: '2745454539', 6: '3C4A494930', 7: '0171090503', 8: '3649494936', 9: '064949291E', A: '7E1111117E', B: '7F49494936', C: '3E41414122', D: '7F4141221C', E: '7F49494941', F: '7F09090901', G: '3E4149497A', H: '7F0808087F', I: '00417F4100', J: '2040413F01', K: '7F08142241', L: '7F40404040', M: '7F020C027F', N: '7F0408107F', O: '3E4141413E', P: '7F09090906', Q: '3E4151215E', R: '7F09192946', S: '4649494931', T: '01017F0101', U: '3F4040403F', V: '1F2040201F', W: '3F4038403F', X: '6314081463', Y: '0708700807', Z: '6151494543', '.': '0060600000', '-': '0808080808', '–': '0808080808', '%': '2313086462', '#': '147F147F14', "'": '0000070000', '’': '0000070000', ',': '0050300000', '&': '3649552250', '!': '00005F0000', '?': '0201510906', '/': '2010080402', '+': '08083E0808', '(': '001C224100', ')': '0041221C00', ':': '0036360000', '*': '14083E0814', '=': '1414141414', '_': '4040404040', '@': '324979413E', '$': '242A7F2A12', '"': '0007000700' };
/* A letter this display does not have, as in a kit named in Greek, is an empty box and not a gap. */
function letters(s, put) { [...s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()].forEach((ch, i) => { const q = G57[ch] || (/[\s\p{Cf}]/u.test(ch) ? '' : '7F4141417F'); if (q) for (let c = 0; c < 5; c++) for (let r = 0; r < 7; r++) if (parseInt(q.substr(c * 2, 2), 16) >> r & 1) put(i * 6 + c, r); }); }
{ let d = ''; letters('Antinode', (c, r) => { d += `M${c + .5} ${r + .5}h.01`; }); $('name').innerHTML = `<svg viewBox=".09 .09 46.82 6.82" aria-hidden="true"><path stroke-width=".82" d="${d}"/></svg>`; }
/* The black behind a display, with its round corners already in the picture, so that the browser need not cut them again at every frame. */
const plate = (g, w, h, r) => { g.fillStyle = T.screen; g.beginPath(); g.moveTo(r, 0); g.arcTo(w, 0, w, h, r); g.arcTo(w, h, 0, h, r); g.arcTo(0, h, 0, 0, r); g.arcTo(0, 0, w, 0, r); g.closePath(); g.fill(); };
const round = (g, list, rad, col) => { g.fillStyle = col; g.beginPath(); for (const [x, y] of list) { g.moveTo(x + rad, y); g.arc(x, y, rad, 0, TAU); } g.fill(); };
/* Where the dots go. Drums: a square grid. Cymbals: rings of holes, like a speaker. */
const grids = {};
function grid(kind, R, pitch, bell = 1) {
  const key = kind + R.toFixed(1) + '|' + pitch + '|' + bell.toFixed(2); if (grids[key]) return grids[key]; const x = [], y = [], r = [], a = [], put = (X, Y) => { x.push(X); y.push(Y); r.push(Math.min(200, Math.round(Math.hypot(X, Y) / (kind === 'drum' ? R * .92 : R) * 200))); a.push(Math.atan2(X, -Y)); };
  if (kind === 'drum') { const far = R - pitch * .75, n = Math.floor(far / pitch); for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) if (Math.hypot(i, k) * pitch <= far) put(k * pitch, i * pitch); }
  else for (let q = R - pitch * .75; q > R * (.07 + C.BELL * bell); q -= pitch * 1.06) { const n = Math.round(TAU * q / pitch / 1.06 / 6) * 6; for (let i = 0; i < n; i++) put(q * Math.cos(i * TAU / n), q * Math.sin(i * TAU / n)); }
  if (Object.keys(grids).length > 400) for (const k in grids) delete grids[k];
  const at = [...new Set(r)], far = r.map(v => at.indexOf(v)), f = l => Float32Array.from(l); return grids[key] = { n: x.length, x: f(x), y: f(y), r, a, at, far: Uint8Array.from(far), turn: [] };      // at: the few different distances from the middle, and far: which of them each dot is at
}
/* The cosine and sine of m times each dot's angle, which every frame needs and which never change. */
const turned = (G, m) => G.turn[m] = G.turn[m] || { c: Float32Array.from(G.a, a => Math.cos(m * a)), s: Float32Array.from(G.a, a => Math.sin(m * a)) };
function disc(g, kind, cx, cy, R, pitch, value, bell = 1) {                // value(i, r, a): 0 to 1, how big dot i is
  const dr = kind === 'drum', G = grid(kind, R, pitch, bell), k = pitch / 6; g.fillStyle = dr ? T.screen : T.metal; g.strokeStyle = dr ? T.edge : T.rim; g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, R - .6, 0, TAU); g.fill(); g.stroke();
  const still = new Path2D(), moving = new Path2D(); for (let i = 0; i < G.x.length; i++) { const v = value(i, G.r[i], G.a[i]), x = cx + G.x[i], y = cy + G.y[i], p = v < .12 ? still : moving, q = (v < .12 ? .85 : 1.05 + 1.5 * Math.min(1, v)) * k; p.moveTo(x + q, y); p.arc(x, y, q, 0, TAU); }
  g.fillStyle = dr ? T.unlit : T.rim; g.fill(still); g.fillStyle = dr ? T.lit : T.hole; g.fill(moving);
  if (!dr) { if (bell > .1) { g.beginPath(); g.arc(cx, cy, R * C.BELL * bell, 0, TAU); g.stroke(); } g.fillStyle = T.hole; g.beginPath(); g.arc(cx, cy, Math.max(1.6, 3.6 * k), 0, TAU); g.fill(); }
}

/* ---------- Where each piece sits ----------
   The kit seen from above, twelve steps wide and ten deep, always filled edge to edge. */
const line = (r, h, n) => Array.from({ length: n }, (_, i) => [i * 12 / n, r, 12 / n, h]), pile = (c, w, tall) => tall.map((h, i) => [c, tall.slice(0, i).reduce((a, b) => a + b, 0), w, h]);
const SEATS = {
  1: line(0, 10, 1), 2: line(0, 10, 2), 3: [...pile(0, 6, [10]), ...pile(6, 6, [5, 5])], 4: [...line(0, 5, 2), ...line(5, 5, 2)], 5: [...line(0, 5, 3), ...line(5, 5, 2)], 6: [...line(0, 5, 3), ...line(5, 5, 3)],
  7: [...pile(0, 4, [4, 3, 3]), ...pile(4, 4, [5, 5]), ...pile(8, 4, [5, 5])], 8: [...pile(0, 4, [4, 3, 3]), ...pile(4, 4, [4, 3, 3]), ...pile(8, 4, [5, 5])], 9: [...line(0, 4, 3), ...line(4, 3, 3), ...line(7, 3, 3)],
  10: [...line(0, 4, 4), ...line(4, 3, 3), ...line(7, 3, 3)], 11: [...line(0, 4, 4), ...line(4, 3, 4), ...line(7, 3, 3)], 12: [...line(0, 4, 4), ...line(4, 3, 4), ...line(7, 3, 4)]
};
const HOME = { crash: [2, 2], kick: [6, 2], ride: [10, 2], splash: [4, 2], china: [11, 3], hat: [2, 5.5, 0, 3], tom: [5.5, 5.5, 1.5, 0], snare: [5.5, 8.5, 1.5, 0], floor: [10, 6, 1, 1], conga: [3, 6, 4, 0], frame: [7, 7, 3, 1], timp: [5, 6, 5, 0] };
/* The grid, in pixels at 100%: a step, a gap, and in the settings the gap and the height of a row (see layout). */
const STEP = 48; let gap = 4, gap2 = 4, row2 = STEP, dial = 1; const px = n => n * STEP - gap;
function arrange() {
  const n = Q.rows.length, slots = SEATS[n];
  if (Q.rows.every(w => w.seat < n) && new Set(Q.rows.map(w => w.seat)).size === n) return Q.rows.map(w => slots[w.seat]);      // already seated: a pad that changes stays where it is
  const seen = {}, want = Q.rows.map(w => { const t = type(w), k = seen[t] = (seen[t] ?? -1) + 1, [x, y, dx = 1.5, dy = 1] = HOME[t]; return { x: x + k * dx, y: y + k * dy, big: TYPES[w.kind][t].d * (drum(w) ? 1 : .9) }; });
  const cost = (i, [x, y, w, h]) => Math.hypot(x + w / 2 - want[i].x, y + h / 2 - want[i].y) + Math.max(0, want[i].big * 7 - Math.min(w, h)) * .9, at = Q.rows.map((_, i) => i); let better = true;
  while (better) { better = false; for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) if (cost(i, slots[at[k]]) + cost(k, slots[at[i]]) < cost(i, slots[at[i]]) + cost(k, slots[at[k]]) - 1e-6) { [at[i], at[k]] = [at[k], at[i]]; better = true; } }
  Q.rows.forEach((w, i) => { w.seat = at[i]; }); return at.map(i => slots[i]);
}
const cell = ([c, r, w, h]) => `--c:${c};--r:${r};--w:${w};--h:${h}`;
/* A piece's disc grows with its size, easing off as it fills its block. A small kit has bigger blocks, so everything in it is drawn larger. */
function discOf(w, [, , sw, sh]) { const W = px(sw), H = px(sh), top = 5 * gap, end = 2 * gap, max = Math.min(W - 2 * end, H - top - end), real = clamp(Math.sqrt(8 / Q.rows.length), .9, 2.2) * (drum(w) ? 160 * Math.pow(w.sound.size / 56, .72) : 155 * Math.pow(w.sound.size / 51, .95)), d = real / Math.pow(1 + Math.pow(real / max, 6), 1 / 6); return { x: W / 2, y: (top + H - end) / 2, R: d / 2 }; }

let pads = [], names = [], lamps = [], seats = [], held = null, hover = -1, heldTimer = 0;
const visOf = w => w.vis = w.vis || { c: null, top: 0, env: 0, peak: 0, fig: figure(w, w.spot.r), a: w.spot.a, wave: 0 };
const kinds = (kind, before = '') => Object.entries(TYPES[kind]).map(([k, t]) => `<option value="${before}${k}">${t.name.toLowerCase()}</option>`).join('');
const both = () => E.KINDS.map(k => `<optgroup label="${k}s">${kinds(k, k + ':')}</optgroup>`).join('');
function drawKit() {
  const s = seats = arrange(), at = document.activeElement, focus = at?.closest?.('.piece')?.dataset.i, asked = names.indexOf(at?.closest?.('.who')), lit = lamps.indexOf(at), room = view.tab === 'room' && !view.fold, macros = mapsOn() && !view.fold;
  $('pieces').innerHTML = Q.rows.map((w, i) => `<button class="cell piece" data-i="${i}" style="${cell(s[i])}"><b></b><canvas></canvas></button><label class="who pick" style="${cell(s[i])}"><span></span><select>${both()}</select></label><button class="lamp" data-i="${i}" style="${cell(s[i])}"></button>`).join(''); pads = [...$('pieces').querySelectorAll('.piece')]; names = [...$('pieces').querySelectorAll('.who')]; lamps = [...$('pieces').querySelectorAll('.lamp')]; for (const w of Q.rows) visOf(w).hum = 0;
  $('pieces').hidden = room || macros; $('plan').hidden = !room; $('matrix').hidden = !macros;
  outsOn(); if (focus !== undefined) pads[focus]?.focus(); if (asked >= 0) names[asked]?.lastChild.focus(); if (lit >= 0) lamps[lit]?.focus(); for (let i = 0; i < pads.length; i++) syncPad(i); wake();
}
/* The outputs beside the main one: whether they are wanted, and on each pad the channels its piece has then. The main output has the first two, and the room mics the last. */
const chans = o => `${2 * o + 1}–${2 * o + 2}`;
function outsOn() { const l = E.outs(), way = $('way'); way.firstChild.textContent = S.apart ? 'separate' : 'one mix'; way.lastChild.value = S.apart ? 'apart' : ''; pads.forEach((el, i) => { const t = S.apart ? chans(l[i]) : ''; if (el.firstChild.textContent !== t) el.firstChild.textContent = t; }); $('roomout').textContent = S.apart ? chans(E.MOST + 1) : ''; }
function syncPad(i) {
  const w = Q.rows[i], el = pads[i]; if (!el) return; const name = rowName(w); const who = names[i]; who.firstChild.textContent = seats[i][2] <= 3 ? name.replace('half-open hat', 'half-open') : name; who.classList.toggle('on', i === Q.sel); who.lastChild.value = w.kind + ':' + type(w); who.lastChild.setAttribute('aria-label', `${name}: swap for another drum or cymbal`); el.setAttribute('aria-label', `${name}, ${Math.round(w.sound.size)} cm, hit ${where(w)}. Enter hits it, arrow keys move the spot.`);
  el.setAttribute('aria-pressed', i === Q.sel); el.classList.toggle('muted', w.mute); visOf(w).dirty = true; const lamp = lamps[i]; lamp.classList.toggle('on', i === Q.sel); lamp.setAttribute('aria-pressed', w.mute); lamp.setAttribute('aria-label', 'Mute ' + name); lamp.title = view.fold ? 'Mute' : '';
}
const where = w => { const r = w.spot.r; return drum(w) ? r > 1 ? 'on the rim' : r < .04 ? 'in the middle' : pct(r) + ' of the way out' : r < C.BELL * w.sound.bell ? 'on the bell' : r > .96 ? 'on the edge' : pct(r) + ' of the way out'; };

/* A hit sets the real patterns swinging, slowed down enough to see. As they fade, the dots settle into the pattern the hit drove hardest. */
function excite(w, r, a, force, hit) {
  const v = visOf(w), set = SETS[w.kind], rr = Math.min(r, .97), t0 = performance.now(); swing(w, t0); v.t = t0; v.c = v.c || new Float32Array(set.length * 5); const c = v.c, b = drum(w) && M.BEATERS[M.DRUMS[type(w)].beater], fc = b && .59 / hit.contact;
  set.forEach((s, i) => {
    let amt, al; if (b) { const q = w.model.modes.find(q => q.z === s.z); if (!q) return; const k = M.MODE_KEYS.findIndex(k => k[0] === s.m && k[1] === s.n); amt = force * (r > 1 ? .15 : 1) * .5 / (s.z.norm * 4 * s.j) * Math.pow(1 + (q.f / fc) ** 2, -b.order / 3) * (k >= 0 ? w.sound.levels[k] : 1); al = Math.min(q.alpha / w.sound.decay, 14) * .55; }
    else { amt = force * .2 / (1 + s.n) / Math.sqrt(s.m + 1); al = clamp(w.model.ring * (.35 + .06 * s.m), .25, 14); }
    const t = tabAt(s.tab, rr); c[i * 5 + 1] += t * Math.cos(s.m * a) * amt; c[i * 5 + 3] += t * Math.sin(s.m * a) * amt; c[i * 5 + 4] = al;
  });
  let e = 0; for (let i = 0; i < c.length; i += 5) e += Math.hypot(c[i], c[i + 1], c[i + 2], c[i + 3]); v.top = e; v.env = 1; v.peak = 0; v.fig = figure(w, r); v.a = a; v.wave = v.struck = t0; v.dirty = true;
}
function swing(w, now) {                                         // brings it up to date in one step, however long it has been, and returns whether it is still moving
  const v = visOf(w), c = v.c, set = SETS[w.kind]; if (!c || !v.top) return false; const dt = Math.max(0, now - v.t) / 1000; v.t += dt * 1000; let e = 0;
  set.forEach((s, i) => { i *= 5; if (!c[i + 4]) return; const th = TAU * 1.5 * s.j / 2.405 * dt, co = Math.cos(th), si = Math.sin(th), d = Math.exp(-c[i + 4] * dt), x = c[i], y = c[i + 2]; c[i] = (x * co + c[i + 1] * si) * d; c[i + 1] = (c[i + 1] * co - x * si) * d; c[i + 2] = (y * co + c[i + 3] * si) * d; c[i + 3] = (c[i + 3] * co - y * si) * d; e += Math.hypot(c[i], c[i + 1], c[i + 2], c[i + 3]); });
  v.env = Math.min(1, e / v.top); if (v.env < .02) { c.fill(0); v.top = v.env = 0; } v.dirty = true; return v.top > 0;
}
let moving = new Float32Array(1024), sizes = new Float32Array(1024);
function paintPad(i, now) {
  const w = Q.rows[i], v = visOf(w), s = seats[i], bell = w.sound.bell, { x, y, R } = discOf(w, s), cv = pads[i].lastChild, key = [w.kind, x, y, R, bell, view.look].join(), G = grid(w.kind, R, 6, w.sound.bell), n = G.n, shown = hover >= 0 && i === Q.sel ? patternOf(w, hover) : null, fig = shown || v.fig, lit = ink(drum(w) ? T.lit : T.hole);
  if (v.still?.fig !== fig || v.still.a !== v.a || v.still.G !== G) v.still = { fig, a: v.a, G, v: Float32Array.from({ length: n }, (_, d) => Math.abs(fig.tab[G.r[d]] * Math.cos(fig.m * (G.a[d] - v.a)))) }; const still = v.still.v;
  const live = v.top && !shown && !calm.matches ? v.env : 0, size = sizes.length >= n ? sizes : sizes = new Float32Array(n * 2);
  if (live) {
    /* Patterns with the same number of lines through the middle turn together, so they are first added up along one radius, and then swept round once. */
    const set = SETS[w.kind], sums = new Map(), far = G.at.length, move = moving.length >= n ? moving : moving = new Float32Array(n * 2); move.fill(0, 0, n);
    for (let k = 0; k < set.length; k++) { const c = v.c[k * 5], z = v.c[k * 5 + 2], { m, tab } = set[k]; if (Math.abs(c) + Math.abs(z) < 1e-5) continue; let p = sums.get(m); if (!p) sums.set(m, p = [new Float32Array(far), new Float32Array(far)]); for (let j = 0; j < far; j++) { const t = tab[G.at[j]]; p[0][j] += t * c; p[1][j] += t * z; } }
    for (const [m, [A, B]] of sums) { const { c, s } = turned(G, m), F = G.far; for (let d = 0; d < n; d++) move[d] += A[F[d]] * c[d] + B[F[d]] * s[d]; }
    let most = 0; for (let d = 0; d < n; d++) { const a = Math.abs(move[d]); if (a > most) most = a; } v.peak = Math.max(v.peak, most, 1e-6); const k = 1.25 / v.peak, calmed = 1 - live;
    for (let d = 0; d < n; d++) { const p = Math.max(Math.abs(move[d]) * k, calmed * still[d]); size[d] = p >= .12 ? 1.05 + 1.5 * Math.min(1, p) : 0; }
  } else for (let d = 0; d < n; d++) size[d] = still[d] >= .12 ? 1.05 + 1.5 * Math.min(1, still[d]) : 0;
  /* As a drum dies away most frames would come out just like the last. If no dot has grown or shrunk by a fiftieth of a pixel since the picture was last drawn, it stays. */
  const z = u * sharp(), ring = i === Q.sel && !calm.matches && now - v.wave < 380, was = cv.shown, ghost = heardSpot(i), looks = [key, z, i === Q.sel && [w.spot.r, w.spot.a], ghost.on && [ghost.r, ghost.a]].join('|');
  if (was && !ring && !was.ring && was.looks === looks) { const far = .02 / z, old = was.size; let d = 0; while (d < n && Math.abs(size[d] - old[d]) <= far) d++; if (d === n) return false; }
  const q = D.sheet(cv, px(s[2]), px(s[3]), z, key, g => disc(g, w.kind, x, y, R, 6, () => 0, bell)), is = cv.shown = was?.size.length === n ? was : { size: new Float32Array(n) }; is.size.set(size.subarray(0, n)); is.ring = ring; is.looks = looks;
  for (let d = 0; d < n; d++) if (size[d]) dot(q, x + G.x[d], y + G.y[d], size[d], lit); const g = D.show(q);
  if (i === Q.sel) {
    const h = drum(w) ? R * .92 : R, X = x + clamp(w.spot.r, 0, 1.08) * h * Math.sin(w.spot.a), Y = y - clamp(w.spot.r, 0, 1.08) * h * Math.cos(w.spot.a), t = Math.max(0, now - v.wave) / 380;      // a busy page can draw a frame stamped just before the hit
    if (t < 1 && !calm.matches) { g.globalAlpha = 1 - t; g.strokeStyle = T.red; g.lineWidth = 2.5; g.beginPath(); g.arc(X, Y, 7 + 24 * t, 0, TAU); g.stroke(); g.globalAlpha = 1; }
    g.fillStyle = drum(w) ? T.screen : T.metal; g.beginPath(); g.arc(X, Y, 8.2, 0, TAU); g.fill(); g.fillStyle = T.red; g.beginPath(); g.arc(X, Y, 5.8, 0, TAU); g.fill();
  }
  if (ghost.on) {
    const h = drum(w) ? R * .92 : R, X = x + clamp(ghost.r, 0, 1.08) * h * Math.sin(ghost.a), Y = y - clamp(ghost.r, 0, 1.08) * h * Math.cos(ghost.a);
    g.fillStyle = T.ghost; g.beginPath(); g.arc(X, Y, 5.8, 0, TAU); g.fill();
  }
  return true;
}
const patternOf = (w, i) => drum(w) ? shapeOf('drum', ...M.MODE_KEYS[i]) : shapeOf('cymbal', ...octavePattern(w, i));

/* ---------- The display ---------- */
const P = 4, LIT = 1.6;
function screenOn(w, h) { const in2 = 2 * (2 * gap2 + 2), cols = Math.floor((w - in2) / P + .01) + 1, rows = Math.floor((h - in2) / P + .01) + 1, x0 = (w - (cols - 1) * P) / 2, y0 = (h - (rows - 1) * P) / 2; return { w, h, cols, rows, at: (c, r) => [x0 + c * P, y0 + r * P] }; }
const unlit = s => g => { plate(g, s.w, s.h, 2 * gap2); const off = []; for (let c = 0; c < s.cols; c++) for (let r = 0; r < s.rows; r++) off.push(s.at(c, r)); round(g, off, .8, T.unlit); }; let onLcd = '';
/* The drum's name and pitch, or whatever you are turning, over a picture of how long it rings, 4 seconds wide. */
function paintLcd(now) {
  const w = E.row(), s = screenOn(8 * STEP - gap2, 2 * row2 - gap2), lit = [], red = [], room = view.tab === 'room', shown = held || (naming ? NAMING : null), one = shown ? shown.name : room ? 'the room' : rowName(w), two = shown ? shown.text() : room ? sizeText() : drum(w) ? `${Math.round(w.model.main.f)} Hz ${note(w.model.main.f)}` : `${Math.round(w.sound.size)} cm`;
  if (mapsOn() && !held && !naming) return paintMacroLcd(now, s);
  const curve = !room || held?.ring, t = curve && 1 / (1 / rings(w) + 1 / w.sound.release), run = curve ? (now - (visOf(w).struck || -1e9)) / 4000 * s.cols : 1e9, going = run < s.cols && !calm.matches, hot = going ? 2 * Math.floor(run / 2) : 0, base = s.rows - 1; lcdNext = going ? visOf(w).struck + Math.min(s.cols, hot + 2) * 4000 / s.cols : 0;
  const plain = [s.w, s.h, gap2, u2 * sharp(), view.look].join(), shows = [plain, one, two, t, hot].join('|'); if (shows === onLcd) return; onLcd = shows; const q = D.sheet($('lcd').firstChild, s.w, s.h, u2 * sharp(), plain, unlit(s));      // the same picture as last time needs no drawing
  letters(one, (c, r) => { if (c < s.cols) lit.push(s.at(c, r)); }); letters(two.replace('×', 'x'), (c, r) => { if (c < s.cols) lit.push(s.at(c, r + 8)); });
  if (curve) for (let c = 0; c < s.cols; c += 2) { const h = Math.round(Math.min(11, s.rows - 19) * Math.exp(-3.45 * (c / s.cols * 4) / t)); for (let i = 0; i <= h; i++) (c === hot ? red : lit).push(s.at(c, base - i)); }
  for (const [x, y] of lit) dot(q, x, y, LIT, ink(T.lit)); for (const [x, y] of red) dot(q, x, y, LIT, ink(T.red)); D.show(q); const say = `${one}, ${two}`; if ($('lcd').ariaLabel !== say) $('lcd').setAttribute('aria-label', say);
}
const mapNow = () => Q.maps[learnAt] || null;
const srcName = inn => inn?.kind === 'macro' ? 'macro ' + ((inn.id | 0) + 1) : inn?.kind === 'cc' ? 'CC ' + inn.id : inn?.kind === 'at' ? 'aftertouch' : inn?.kind === 'bend' ? 'bend' : inn?.kind === 'vel' ? 'velocity' : inn?.kind === 'lfo' ? 'lfo ' + ((inn.id | 0) + 1) : inn?.kind === 'adsr' ? 'adsr ' + ((inn.id | 0) + 1) : inn?.kind === 'rand' ? 'random' : 'macro 1';
const amtText = a => (a > 0 ? '+' : '') + Math.round(a * 100) + '%';
const SRC = 4000, lfoKnob = (i, n) => SRC + i * 2 + n, adsrKnob = (p, e, n) => SRC + 10 + p * 8 + e * 4 + n, isSrcKnob = k => k >= SRC && k < SRC + 10 + 12 * 8;
const knobTitle = k => { if (k === 90) return 'kit'; if (k >= 0 && k < 13) return ['volume', 'reverb', 'spill', 'close mics', 'overheads', 'room mics', 'room size', 'walls', 'ceiling', 'over distance', 'over spread', 'room distance', 'room spread'][k]; if (k >= SRC && k < SRC + 4) return 'lfo ' + (Math.floor((k - SRC) / 2) + 1) + ((k - SRC) % 2 ? ' shape' : ' rate'); if (k >= SRC + 10 && k < SRC + 10 + 12 * 8) { const n = k - SRC - 10, p = Math.floor(n / 8), e = Math.floor((n % 8) / 4), w = Q.rows[p]; return (p + 1) + ' ' + (w ? rowName(w) : 'pad ' + (p + 1)) + ' adsr ' + (e + 1) + ' ' + ['attack', 'decay', 'sustain', 'release'][n % 4]; } const p = k >= 1000 ? Math.floor((k - 1000) / 20) : Math.floor((k - 100) / 20), n = k >= 1000 ? (k - 1000) % 20 : (k - 100) % 20, w = Q.rows[p], name = w ? rowName(w) : 'pad ' + (p + 1); if (k >= 1000) return (p + 1) + ' ' + name + (w && !drum(w) ? ' ' + (OCT[n] || 'node ' + (n + 1)) : ' node ' + (n + 1)); const pads = w && !drum(w) ? ['level', 'size', 'weight', n === 3 && type(w) === 'hat' ? 'openness' : 'bell', 'rivets', 'tape', 'force', 'bloom', 'decay', 'release', 'mute', 'hit position', 'hit direction'] : ['level', 'size', 'depth', 'tension', 'wires', 'damp', 'force', 'drop', 'decay', 'release', 'mute', 'hit position', 'hit direction']; return (p + 1) + ' ' + name + ' ' + (pads[n] || ''); };
const liveSrc = inn => {
  if (!inn || inn.kind === 'macro' || !inn.kind) return Q.macros[inn?.id | 0]?.value || 0;
  if (inn.kind === 'cc') { const hit = (liveMacros?.cc || []).find(q => q[0] === inn.id); return hit ? +hit[1] : 0; }
  if (inn.kind === 'at') return liveMacros?.at || 0; if (inn.kind === 'bend') return liveMacros ? liveMacros.bend ?? .5 : .5;
  if (inn.kind === 'vel') { const i = inn.body ? Q.rows.findIndex(w => w.id === inn.body) : Q.sel; return i >= 0 ? liveMacros?.vel?.[i] || 0 : 0; }
  if (inn.kind === 'lfo') return liveMacros?.lfo?.[inn.id | 0] || 0;
  if (inn.kind === 'adsr' || inn.kind === 'rand') { const i = inn.body ? Q.rows.findIndex(w => w.id === inn.body) : Q.sel; if (i < 0) return 0; return inn.kind === 'rand' ? liveMacros?.rand?.[i] || 0 : liveMacros?.adsr?.[i]?.[inn.id | 0] || 0; }
  return 0;
};
const mappedBy = k => Q.maps.findIndex(o => o.knob === k);
const mapAdd = k => Q.maps.reduce((d, o) => o.knob === k ? d + liveSrc(o.src) * o.amount : d, 0);
const heardX = (k, x) => mappedBy(k) < 0 ? x : clamp(x + mapAdd(k), 0, 1);
function heardSpot(i) {
  const w = Q.rows[i], max = drum(w) ? 1.08 : 1, pk = 100 + i * 20 + 11, tk = 100 + i * 20 + 12, on = mappedBy(pk) >= 0 || mappedBy(tk) >= 0; let r = w.spot.r, a = w.spot.a;
  if (mappedBy(pk) >= 0) r = max * heardX(pk, clamp(r / max, 0, 1));
  if (mappedBy(tk) >= 0) { let t = a; if (t < 0 || t > TAU) t -= TAU * Math.floor(t / TAU); a = TAU * heardX(tk, clamp(t / TAU, 0, 1)); }
  return { r, a, on };
}
function paintMacroLcd(now, s) {
  const o = mapNow(), inn = o ? liveSrc(o.src) : Q.macros[macroAt]?.value || 0, one = o ? srcName(o.src) : 'macro ' + (macroAt + 1), two = o ? knobTitle(o.knob) : 'right-click a knob';
  const plain = [s.w, s.h, gap2, u2 * sharp(), view.look, 'macro'].join(), shows = [plain, one, two, inn.toFixed(3), o ? o.amount.toFixed(3) : ''].join('|'); if (shows === onLcd) return; onLcd = shows;
  const q = D.sheet($('lcd').firstChild, s.w, s.h, u2 * sharp(), plain, unlit(s)), lit = [], red = [];
  letters(one, (c, r) => { if (c < s.cols) lit.push(s.at(c, r)); }); letters(two.replace('×', 'x'), (c, r) => { if (c < s.cols) lit.push(s.at(c, r + 8)); });
  letters(o ? amtText(o.amount) : Math.round(inn * 100) + '%', (c, r) => { if (c < s.cols) red.push(s.at(c, r + 16)); });
  for (const [x, y] of lit) dot(q, x, y, LIT, ink(T.lit)); for (const [x, y] of red) dot(q, x, y, LIT, ink(T.red)); D.show(q); $('lcd').setAttribute('aria-label', one + ', ' + two);
}
const srcValue = inn => inn?.kind === 'vel' ? 'vel:' + (inn.body || '') : inn?.kind === 'rand' ? 'rand:' + (inn.body || '') : inn?.kind === 'adsr' ? 'adsr:' + (inn.body || '') + ':' + (inn.id | 0) : inn?.kind === 'macro' || inn?.kind === 'lfo' ? inn.kind + ':' + (inn.id | 0) : (inn?.kind || 'macro') + ':' + (inn?.id || 0);
const srcFrom = v => { const [kind, id, more] = v.split(':'); return kind === 'vel' || kind === 'rand' ? { kind, id: 0, body: +id } : kind === 'adsr' ? { kind, id: +more || 0, body: +id } : kind === 'macro' || kind === 'lfo' ? { kind, id: +id } : { kind, id: +id }; };
function srcOptions() {
  const group = (label, html) => `<optgroup label="${label}">${html}</optgroup>`;
  const macros = Array.from({ length: 8 }, (_, i) => `<option value="macro:${i}">macro ${i + 1}</option>`).join('');
  const cc = Array.from({ length: 128 }, (_, c) => `<option value="cc:${c}">CC ${c}</option>`).join('') + '<option value="at:0">aftertouch</option><option value="bend:0">bend</option>';
  const lfos = '<option value="lfo:0">lfo 1</option><option value="lfo:1">lfo 2</option>';
  const bodies = Q.rows.map((w, i) => group(safe((i + 1) + ' ' + rowName(w)), `<option value="adsr:${w.id}:0">adsr 1 ${rowName(w)}</option><option value="adsr:${w.id}:1">adsr 2 ${rowName(w)}</option><option value="vel:${w.id}">velocity ${rowName(w)}</option><option value="rand:${w.id}">random ${rowName(w)}</option>`)).join('');
  return group('Macros', macros) + group('CC', cc) + group('LFOs', lfos) + bodies;
}
const sameSrc = (a, b) => a && b && a.kind === b.kind && (a.id | 0) === (b.id | 0) && (a.body || 0) === (b.body || 0);
const addMap = (src, knob) => { if (Q.maps.length >= 128 || Q.maps.some(o => o.knob === knob && sameSrc(o.src, src))) return; Q.maps.push({ src, knob, amount: 1 }); };
function fillMacroOuts() {
  const opts = srcOptions();
  $('macroList').innerHTML = Q.maps.map((q, i) => `<div class="mapRow" data-i="${i}"><select aria-label="Modulation source">${opts}</select><button type="button" class="learn" aria-pressed="${learnAt === i}">${learnAt === i ? 'learning' : 'learn'}</button><label class="mapAmt"><input type="range" min="-100" max="100" value="${Math.round(q.amount * 100)}" aria-label="Modulation amount"><b>${amtText(q.amount)}</b></label><span>${knobTitle(q.knob)}</span><button type="button" class="drop" aria-label="Remove this mapping">×</button></div>`).join('') || '<span>right-click a knob to map it</span>';
  [...$('macroList').querySelectorAll('.mapRow')].forEach((row, i) => { row.querySelector('select').value = srcValue(Q.maps[i].src); });
}
let macroBar = [];
function drawMacroBar() {
  if (macroBar.length === 8) { for (const k of macroBar) syncKnob(k); return; }
  $('macroBar').textContent = ''; macroBar = Q.macros.map((m, i) => makeKnob($('macroBar'), { name: 'macro ' + (i + 1), tag: String(i + 1), cap: 'd', map: lin(0, 1), show: pct, knob: 3000 + i, get: () => Q.macros[i].value, set: v => { Q.macros[i].value = v; onLcd = ''; sync(); }, base: () => 0, small: true }, cell([i, 0, 1, 1])));
}
function stopLearn() { if (learnAt < 0) return; learnAt = -1; window.antinode?.post?.({ t: 'learn', on: false }); if (mapsOn()) fillMacroOuts(); }
function startLearn(i) { if (!Q.maps[i]) return; if (learnAt === i) return stopLearn(); learnAt = i; window.antinode?.post?.({ t: 'learn', on: true }); showHeld({ name: 'learn', text: () => 'move a midi control' }, true); fillMacroOuts(); }
const DIVS = ['1/1', '1/2', '1/4', '1/4T', '1/8', '1/8T', '1/16', '1/32'], SHAPES = ['sine', 'triangle', 'saw', 'down', 'square', 'random', 'glider'];
const divMap = { to: x => Math.round(x * 7), from: v => clamp(v, 0, 7) / 7 };
let sourcesOpen = false, sourceKnobs = [], envDrag = null;
function bodyAdsr(ch) { Q.adsrs = E.adsrsNow(); return Q.adsrs.find(o => o.ch === ch) || Q.adsrs[0]; }
const morphOf = (v, morph) => { morph = clamp(morph || 0, -1, 1); v = clamp(v, 0, 1); if (Math.abs(morph) < 1e-4) return v; const x = v * 2 - 1; if (morph > 0) { const k = 1 + 6 * morph; return .5 + .5 * Math.tanh(x * k) / Math.tanh(k); } return .5 + (v - .5) * (1 + morph); };
const sineTri = phase => phase < .25 ? .5 + 2 * phase : phase < .75 ? 1.5 - 2 * phase : 2 * phase - 1.5;
const triSkew = (phase, morph) => { const p = clamp(.5 + .5 * morph, .02, .98); return phase < p ? phase / p : (1 - phase) / (1 - p); };
const squareSlew = (phase, slew) => slew < 1e-4 ? (phase < .5 ? 1 : 0) : phase < slew ? phase / slew : phase < .5 ? 1 : phase < .5 + slew ? 1 - (phase - .5) / slew : 0;
function randHold(cycle, live, i) {
  if (cycle >= 1) return live.next?.[i] ?? .5;
  if (cycle === 0) return live.hold?.[i] ?? .5;
  if (cycle === -1) return live.prev?.[i] ?? .5;
  return live.older?.[i] ?? live.prev?.[i] ?? .5;
}
function lfoAt(o, t, live, i) {
  const cycle = Math.floor(t); let phase = t - cycle; if (phase < 0) phase += 1;
  const m = clamp(o.morph || 0, -1, 1), slew = Math.abs(m), hold = randHold(cycle, live, i), next = randHold(cycle + 1, live, i), prev = randHold(cycle - 1, live, i);
  if (o.shape === 'sine') { const sine = .5 + .5 * Math.sin(TAU * phase); return m < 0 ? sine + (sineTri(phase) - sine) * (-m) : morphOf(sine, m); }
  if (o.shape === 'triangle') return triSkew(phase, m);
  if (o.shape === 'saw') return morphOf(phase, m);
  if (o.shape === 'down') return morphOf(1 - phase, m);
  if (o.shape === 'square') return squareSlew(phase, slew * .49);
  if (o.shape === 'random') return slew < 1e-4 || phase >= slew ? hold : prev + (hold - prev) * (phase / slew);
  if (o.shape === 'glider') { let u = phase; if (slew > 1e-4) { const e = u * u * (3 - 2 * u); u += (e - u) * slew; } return hold + (next - hold) * u; }
  return .5 + .5 * Math.sin(TAU * phase);
}
const susDb = v => v < .001 ? '-∞ dB' : tenths(20 * Math.log10(v)) + ' dB';
const susMap = { to: x => x < .002 ? 0 : Math.pow(10, -3 * (1 - x)), from: v => v < .001 ? 0 : clamp(1 + Math.log10(v) / 3, 0, 1) };      // the knob runs from -60 dB to 0 dB
function adsrBox(e, w, h) {
  const pad = 7 * u, hold = Math.max(.12, .28 * (e.a + e.d + e.r)), total = e.a + e.d + hold + e.r, X = t => pad + (w - 2 * pad) * t / total, Y = v => pad + (h - 2 * pad) * (1 - v);
  return { pad, hold, total, X, Y, a: [X(e.a), Y(1)], d: [X(e.a + e.d), Y(e.s)], r: [X(total), Y(0)] };
}
function adsrPlay(e, b, stage, level) {
  const lv = clamp(level, 0, 1);
  if (stage === 1) return [b.X(e.a * lv), b.Y(lv)];
  if (stage === 2) { const t = e.s >= .999 ? 0 : clamp((1 - lv) / Math.max(1e-6, 1 - e.s), 0, 1); return [b.X(e.a + e.d * t), b.Y(lv)]; }
  if (stage === 3) return [b.X(e.a + e.d), b.Y(e.s)];
  if (stage === 4) { const t = e.s < .001 ? 1 : clamp(1 - lv / e.s, 0, 1); return [b.X(e.a + e.d + b.hold + e.r * t), b.Y(lv)]; }
  return [b.X(0), b.Y(0)];
}
function paintPlot(cv, draw) { const w = cv.clientWidth, h = cv.clientHeight; if (w < 2 || h < 2) return; const g = fit(cv, w, h, 1); g.fillStyle = T.screen; g.fillRect(0, 0, w, h); draw(g, w, h); }
function heardLfoSet(i) {
  const o = Q.lfos[i], rate = o.sync ? Math.round(heardX(lfoKnob(i, 0), clamp(o.rate, 0, 7) / 7) * 7) : exp(.05, 20).to(heardX(lfoKnob(i, 0), exp(.05, 20).from(o.rate)));
  return { ...o, rate, morph: lin(-1, 1).to(heardX(lfoKnob(i, 1), (clamp(o.morph || 0, -1, 1) + 1) / 2)) };
}
function heardAdsrSet(pad, i, e) {
  const turn = (n, map, v) => map.to(heardX(adsrKnob(pad, i, n), clamp(map.from(v), 0, 1)));
  return { a: turn(0, exp(.001, 8), e.a), d: turn(1, exp(.001, 8), e.d), s: turn(2, susMap, e.s), r: turn(3, exp(.001, 8), e.r) };
}
function paintSources() {
  const body = $('sourcesBody'); if (!sourcesOpen || !body || body.hidden) return;
  const w = E.row(), env = bodyAdsr(w.id), live = liveMacros || {}, row = Q.sel;
  body.querySelectorAll('canvas[data-lfo]').forEach(cv => { const i = +cv.dataset.lfo, o = heardLfoSet(i); paintPlot(cv, (g, W, H) => {
    const pad = 6 * u, span = Math.max(8, W - 2 * pad), Y = v => pad + (H - 2 * pad) * (1 - v), phase = live.phase?.[i] ?? 0;
    g.strokeStyle = T.unlit; g.lineWidth = 1.2 * u; g.beginPath(); g.moveTo(pad, Y(.5)); g.lineTo(pad + span, Y(.5)); g.stroke();
    g.strokeStyle = T.lit; g.lineWidth = 1.8 * u; g.beginPath(); for (let x = 0; x <= 96; x++) { const t = phase - 2 * (1 - x / 96), v = lfoAt(o, t, live, i), X = pad + span * x / 96; x ? g.lineTo(X, Y(v)) : g.moveTo(X, Y(v)); } g.stroke();
  }); });
  body.querySelectorAll('canvas[data-adsr]').forEach(cv => { const i = +cv.dataset.adsr, e = heardAdsrSet(row, i, env.env[i]); paintPlot(cv, (g, W, H) => {
    const b = adsrBox(e, W, H); g.strokeStyle = T.unlit; g.lineWidth = 1.2 * u; g.beginPath(); g.moveTo(b.pad, b.Y(0)); g.lineTo(W - b.pad, b.Y(0)); g.stroke();
    g.strokeStyle = T.lit; g.lineWidth = 1.8 * u; g.beginPath(); g.moveTo(b.X(0), b.Y(0)); g.lineTo(...b.a); g.lineTo(...b.d); g.lineTo(b.X(e.a + e.d + b.hold), b.Y(e.s)); g.lineTo(...b.r); g.stroke();
    g.fillStyle = T.lit; for (const p of [b.a, b.d, b.r]) { g.beginPath(); g.arc(p[0], p[1], 4.2 * u, 0, TAU); g.fill(); }
    const play = adsrPlay(e, b, live.stage?.[row]?.[i] || 0, live.adsr?.[row]?.[i] || 0); g.fillStyle = T.red; g.beginPath(); g.arc(play[0], play[1], 3.2 * u, 0, TAU); g.fill();
  }); });
}
function addSrcKnob(host, o) { const k = makeKnob(host, { small: true, free: true, cap: 'c', ...o }, ''); k.el.classList.add('srcKnob'); const v = document.createElement('b'); v.className = 'srcVal'; k.el.append(v); sourceKnobs.push(k); return k; }
function drawSources(force) {
  const bar = $('sourcesBar'), body = $('sourcesBody'); if (!bar || !body) return;
  bar.setAttribute('aria-expanded', sourcesOpen); body.hidden = !sourcesOpen; $('sources').classList.toggle('open', sourcesOpen);
  if (!sourcesOpen) { sourceKnobs = []; return; }
  const w = E.row(), env = bodyAdsr(w.id);
  if (!force && body.dataset.who === String(w.id) && body.querySelector('.srcGrid') && (envDrag || body.contains(document.activeElement))) { paintSources(); for (const k of sourceKnobs) syncKnob(k); return; }
  sourceKnobs = []; body.dataset.who = w.id;
  body.innerHTML = `<div class="srcGrid">${Q.lfos.map((o, i) => `<div class="srcCard" data-lfo="${i}"><b>lfo ${i + 1}</b><canvas data-lfo="${i}" aria-hidden="true"></canvas><select data-lfo-wave="${i}" aria-label="lfo ${i + 1} wave">${SHAPES.map(s => `<option${s === o.shape ? ' selected' : ''}>${s}</option>`).join('')}</select><div class="srcKnobs pair" data-lfo-knobs="${i}"></div><div class="srcChecks"><label><input type="checkbox" data-lfo-sync="${i}"${o.sync ? ' checked' : ''}> sync</label><label><input type="checkbox" data-lfo-retrig="${i}"${o.retrig ? ' checked' : ''}> retrig</label></div></div>`).join('')}${env.env.map((e, i) => `<div class="srcCard" data-adsr="${i}"><b>adsr ${i + 1} ${rowName(w)}</b><canvas data-adsr="${i}" aria-label="adsr ${i + 1}"></canvas><div class="srcKnobs" data-env="${i}"></div></div>`).join('')}</div>`;
  Q.lfos.forEach((o, i) => { const host = body.querySelector(`.srcKnobs[data-lfo-knobs="${i}"]`);
    addSrcKnob(host, o.sync ? { name: 'rate', say: 'lfo ' + (i + 1) + ' rate', knob: lfoKnob(i, 0), map: divMap, show: v => DIVS[clamp(v, 0, 7) | 0], get: () => Q.lfos[i].rate, set: v => { Q.lfos[i].rate = v; paintSources(); }, base: () => 2 } : { name: 'rate', say: 'lfo ' + (i + 1) + ' rate', knob: lfoKnob(i, 0), map: exp(.05, 20), show: v => tenths(v) + ' Hz', get: () => Q.lfos[i].rate, set: v => { Q.lfos[i].rate = v; paintSources(); }, base: () => 1 });
    addSrcKnob(host, { name: 'shape', say: 'lfo ' + (i + 1) + ' shape', knob: lfoKnob(i, 1), map: lin(-1, 1), show: v => Math.round(v * 100) + '%', get: () => Q.lfos[i].morph, set: v => { Q.lfos[i].morph = v; paintSources(); }, base: () => 0 });
  });
  env.env.forEach((e, i) => { const host = body.querySelector(`.srcKnobs[data-env="${i}"]`), pad = Q.sel, set = (key, v) => { bodyAdsr(E.row().id).env[i][key] = v; Q.adsrs = E.adsrsNow(); paintSources(); };
    addSrcKnob(host, { name: 'attack', say: 'adsr ' + (i + 1) + ' attack', knob: adsrKnob(pad, i, 0), map: exp(.001, 8), show: secs, get: () => bodyAdsr(E.row().id).env[i].a, set: v => set('a', v), base: () => .001 });
    addSrcKnob(host, { name: 'decay', say: 'adsr ' + (i + 1) + ' decay', knob: adsrKnob(pad, i, 1), map: exp(.001, 8), show: secs, get: () => bodyAdsr(E.row().id).env[i].d, set: v => set('d', v), base: () => .12 });
    addSrcKnob(host, { name: 'sustain', say: 'adsr ' + (i + 1) + ' sustain', knob: adsrKnob(pad, i, 2), map: susMap, show: susDb, get: () => bodyAdsr(E.row().id).env[i].s, set: v => set('s', v), base: () => .7 });
    addSrcKnob(host, { name: 'release', say: 'adsr ' + (i + 1) + ' release', knob: adsrKnob(pad, i, 3), map: exp(.001, 8), show: secs, get: () => bodyAdsr(E.row().id).env[i].r, set: v => set('r', v), base: () => .25 });
  });
  paintSources(); for (const k of sourceKnobs) syncKnob(k); requestAnimationFrame(paintSources);
}
function drawMacros() {
  if (learnAt >= Q.maps.length) stopLearn(); drawMacroBar(); fillMacroOuts(); drawSources(); onLcd = ''; paintLcd(performance.now());
}
function hideMap() { $('mapMenu').hidden = true; mapKnob = -1; }
let mapX = 0, mapY = 0;
function placeMap(x, y) {
  const box = $('mapMenu'), win = $('win').getBoundingClientRect(); mapX = x; mapY = y; box.hidden = false;
  const w = box.offsetWidth, h = box.offsetHeight; let left = x - win.left, top = y - win.top;
  if (left + w > win.width - 8) left = win.width - w - 8; if (top + h > win.height - 8) top = y - win.top - h;
  box.style.left = clamp(left, 8, Math.max(8, win.width - w - 8)) + 'px'; box.style.top = clamp(top, 8, Math.max(8, win.height - h - 8)) + 'px';
}
function openMap(k, x, y) {
  if (!(k >= 0) || k === 90 || (k >= 3000 && !isSrcKnob(k))) return; mapKnob = k; const box = $('mapMenu'), on = mappedBy(k);
  box.innerHTML = Q.macros.map((m, i) => `<button type="button" data-macro="${i}">map to ${m.name.toLowerCase()}</button>`).join('') + '<button type="button" data-macro="midi">map from MIDI</button>' + (on >= 0 ? '<button type="button" data-macro="-1">unmap</button>' : '');
  placeMap(x, y);
}
function openBodyMap(i, x, y) {
  if (i !== Q.sel) pick(i); mapKnob = -1; $('mapMenu').innerHTML = '<button type="button" data-spot="11">map position</button><button type="button" data-spot="12">map direction</button>'; placeMap(x, y);
}
function mapTo(i) {
  if (!(mapKnob >= 0)) return hideMap(); remember();
  if (i < 0) Q.maps = Q.maps.filter(o => o.knob !== mapKnob);
  else if (i === 'midi') { addMap({ kind: 'macro', id: macroAt }, mapKnob); hideMap(); save(); view.tab = 'maps'; draw(); startLearn(Q.maps.length - 1); return; }
  else { addMap({ kind: 'macro', id: i }, mapKnob); macroAt = i; }
  hideMap(); save(); if (mapsOn()) drawMacros(); else sync();
}
let lcdNext = 0;                                                  // when the red mark crossing the display moves on
/* ---------- Knobs ---------- */
let knobs = [];
/* o: name, cap, map, get, set, show, base (where a double click goes), after (what to do when let go), pattern (its number, for the disc kind) */
const ticks = (lit, on) => { let d = ''; for (let i = 0; i < 13; i++) if (i < lit === on) { const a = (135 + 22.5 * i) * Math.PI / 180; d += `M${(24 + 21.4 * Math.cos(a)).toFixed(1)} ${(24 + 21.4 * Math.sin(a)).toFixed(1)}h.01`; } return d || 'M0 0'; };
let turns = 0;      // every touch of any knob has a number of its own, so that no two are undone as one
function makeKnob(host, o, css) {
  const el = document.createElement('div'); el.className = 'cell knob' + (o.pattern >= 0 ? ' disc' : '') + (o.small ? ' small' : ''); el.style.cssText = css; el.tabIndex = 0; el.setAttribute('role', 'slider'); el.setAttribute('aria-label', o.say || o.name); el.setAttribute('aria-valuemin', 0); el.setAttribute('aria-valuemax', 100);
  el.innerHTML = o.pattern >= 0 ? '<canvas></canvas><span></span>' : '<span></span><svg viewBox="1 1 46 46" aria-hidden="true"><path class="off" stroke-width="3.2"/><path class="on" stroke-width="3.2"/><circle class="cap" cx="24" cy="24" r="16.8" stroke-width="1.4"/><circle class="ghost" cx="24" cy="2.6" r="2.3"/><circle class="dot" cx="24" cy="12.9" r="2.5"/></svg>';
  host.append(el); const k = { ...o, el, x: () => clamp(o.map.from(o.get()), 0, 1), text: () => o.show(o.get()) }; el.children[o.pattern >= 0 ? 1 : 0].textContent = o.tag || o.name; const undoName = o.say || o.name; if (o.knob >= 0) el.dataset.knob = o.knob;
  let id = ++turns, drag = null, wait = 0; const put = (x, g) => { x = clamp(x, 0, 1); if (Math.abs(x - k.x()) < 1e-6) return; remember(g); o.set(o.map.to(x)); if (!o.free) touched(); showHeld(k); sync(); save(); };
  let hand = false; el.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); hand = true; el.focus({ preventScroll: true }); hand = false; try { el.setPointerCapture(e.pointerId); } catch {} drag = { x: e.clientX, y: e.clientY, v: k.x(), g: undoName + (id = ++turns) }; showHeld(k, true); });
  el.addEventListener('pointermove', e => { if (!drag) return; const d = (e.clientX - drag.x - (e.clientY - drag.y)) / (190 * Math.max(.8, u2)) * (e.shiftKey ? .2 : 1); drag.x = e.clientX; drag.y = e.clientY; if (!d) return; drag.v = clamp(drag.v + d, 0, 1); put(drag.v, drag.g); });
  const up = () => { if (!drag) return; drag = null; showHeld(k); };
  el.addEventListener('contextmenu', e => { e.preventDefault(); if (k.knob >= 0) openMap(k.knob, e.clientX, e.clientY); });
  const near = () => { k.near = true; showHeld(k); }, away = () => { k.near = false; if (!drag && held === k) { letHeld(); paintLcd(performance.now()); } };      // pointing at a knob, or reaching it with the Tab key, shows what it is set to
  el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !e.buttons) near(); }); el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') away(); }); el.addEventListener('focus', () => { if (!hand && byKeys(el)) near(); }); el.addEventListener('blur', away);
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('dblclick', () => { put(o.map.from(o.base()), undoName + (id = ++turns)); });
  /* A notch of a mouse's wheel is one big step, a stroke on a trackpad dozens of tiny ones. A slow notch is tiny too on a Mac, but comes by itself, and then counts for half a step at least. With Shift, for fine steps, a Mac says that the wheel went sideways. */
  let rolled = -1e9;
  el.addEventListener('wheel', e => { e.preventDefault(); const d = e.deltaY || (e.shiftKey ? e.deltaX : 0); if (!d) return; const alone = e.timeStamp - rolled > 150; rolled = e.timeStamp; put(k.x() - Math.sign(d) * clamp(Math.abs(d) * (e.deltaMode ? 33 : 1) / 40, alone ? .5 : .15, 1) * (e.shiftKey ? .004 : .02), undoName + 'w' + id); clearTimeout(wait); wait = setTimeout(() => { id = ++turns; }, 350); }, { passive: false });
  el.addEventListener('keydown', e => { const d = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02, PageUp: .1, PageDown: -.1 }[e.key], to = d ? k.x() + d * (e.shiftKey ? .2 : 1) : e.key === 'Home' ? 0 : e.key === 'End' ? 1 : null; if (to === null) return; e.preventDefault(); put(to, undoName + 'k' + id); clearTimeout(wait); wait = setTimeout(() => { id = ++turns; }, 350); });
  if (o.pattern >= 0) { const on = () => { hover = o.pattern; visOf(E.row()).dirty = true; wake(); }, off = () => { if (drag) return; hover = -1; visOf(E.row()).dirty = true; wake(); }; el.addEventListener('pointerenter', on); el.addEventListener('focus', on); el.addEventListener('pointerleave', off); el.addEventListener('blur', off); el.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') off(); }); }
  k.drop = () => { drag = null; }; return k;
}
function syncKnob(k) {
  k.el.classList.toggle('mapped', k.knob >= 0 && mappedBy(k.knob) >= 0);      /* the knob number changes with the chosen piece, even when the value does not */
  const x = k.x(), hx = k.knob >= 0 ? heardX(k.knob, x) : x, t = k.text(), lit = x < .004 ? 1 : Math.min(13, 1 + Math.round(x * 12)), w = E.row(), looks = [x.toFixed(4), hx.toFixed(4), t, view.look, k.label?.(), k.pattern >= 0 && [w.kind, w.sound.bell, dial, sharp(), k.pattern, drum(w) || octavePattern(w, k.pattern)]].join('|'); if (looks === k.looks) return; k.looks = looks;      // only what has changed is drawn again
  k.el.setAttribute('aria-valuenow', Math.round(x * 100)); k.el.setAttribute('aria-valuetext', t); const shown = k.el.querySelector('.srcVal'); if (shown) shown.textContent = t;
  if (k.pattern >= 0) {
    const c = 28, g = fit(k.el.firstChild, 2 * c, 2 * c, dial), s = patternOf(w, k.pattern), R = 19.8;      // the same ring and the same size as the other knobs
    if (k.label) k.el.children[1].textContent = k.label();
    for (const on of [false, true]) { const d = []; for (let i = 0; i < 13; i++) if (i < lit === on) { const a = (135 + 22.5 * i) * Math.PI / 180; d.push([c + 24.2 * Math.cos(a), c + 24.2 * Math.sin(a)]); } round(g, d, 1.8, on ? T.ink : T.rest); }
    if (k.knob >= 0 && mappedBy(k.knob) >= 0) { const a = (135 + 270 * hx) * Math.PI / 180; round(g, [[c + 24.2 * Math.cos(a), c + 24.2 * Math.sin(a)]], 2.4, T.ghost); }
    disc(g, w.kind, c, c, R, R / 6.1, (i, r, a) => Math.abs(s.tab[r] * Math.cos(s.m * a)), w.sound.bell); return;
  }
  const [off, on, cap, ghost, dot] = k.el.querySelector('svg').children; off.setAttribute('d', ticks(lit, false)); on.setAttribute('d', ticks(lit, true)); cap.style.fill = T[k.cap]; cap.style.stroke = k.cap === 'b' ? T.b : T.line; dot.style.fill = k.cap === 'b' || k.cap === 'c' ? '#fff' : '#141414'; dot.setAttribute('transform', `rotate(${(-135 + 270 * x).toFixed(1)} 24 24)`); ghost.setAttribute('transform', `rotate(${(-135 + 270 * hx).toFixed(1)} 24 24)`);
}
/* The display shows the knob you are turning or pointing at, then goes back to the drum. */
function showHeld(k, stay) { held = k; clearTimeout(heldTimer); if (!stay && !k.near) heldTimer = setTimeout(() => { held = null; paintLcd(performance.now()); }, 1600); paintLcd(performance.now()); }
const letHeld = () => { held = null; clearTimeout(heldTimer); };

const WHOLE_KNOB = { volume: 0, room: 1, ring: 2, close: 3, over: 4, away: 5, space: 6, walls: 7, ceiling: 8 };
const SOUND_KNOB = { level: 0, size: 1, depth: 2, thick: 2, tight: 3, bell: 3, open: 3, snares: 4, rivets: 4, muffle: 5, tape: 5, force: 6, glide: 7, bloom: 7, decay: 8, release: 9 };
const whole = (host, key, css, small) => { const [name, cap, map, show, base, tag] = WHOLE[key]; return makeKnob(host, { name, tag, cap, map, show, small, knob: WHOLE_KNOB[key], free: key === 'volume', base: () => (key === 'ring' && Q.own ? Q.own.spill : E.home()[key]) ?? base, get: () => S[key], set: v => { E.setKit(key, v); if (key === 'walls') plan(); } }, css); };
/* Where a pair of mics stands, as two knobs: how far in front of the snare, and how far apart. The same as dragging them on the floor plan. */
const micKnob = (host, pair, row, css) => {
  const i = pair * 2 - 1, far = row === 1, half = far ? 1 : 0, name = pair === 1 ? 'overheads' : 'room mics', least = () => far ? E.house.y0 + .2 : .1, span = () => far ? E.house.d - .4 : E.house.w / 2 - .3, at = () => { const [x, y] = E.spots[i]; return [x - E.RM.MIDDLE, y]; };
  return makeKnob(host, { name, tag: far ? 'distance' : 'spread', say: name + (far ? ' distance' : ' spread'), cap: 'a', knob: 9 + (pair - 1) * 2 + (far ? 0 : 1), map: { to: x => least() + x * span(), from: v => (v - least()) / span() },
    show: v => far ? tenths(Math.abs(v)) + (v < -.05 ? ' m behind' : ' m in front') : tenths(2 * v) + ' m apart', base: () => E.home()[pair === 1 ? 'overAt' : 'roomAt'][half], get: () => at()[half], set: v => { const p = at(); p[half] = v; E.moveMic(i, E.RM.MIDDLE + p[0], p[1]); plan(); } }, css);
};
let masters = [], panel = '';
/* What decides which knobs are there. Two pieces with the same ones can share them, so going from drum to drum only turns them. */
const panelFor = w => view.tab + (view.tab === 'room' || mapsOn() ? '' : view.tab === 'sound' && ORDER[type(w)] ? type(w) : w.kind);
function bindPadKnobs() {
  const w = E.row(), list = ORDER[type(w)] || ORDER[w.kind];
  knobs.forEach((k, i) => { k.knob = view.tab === 'patterns' ? 1000 + Q.sel * 20 + i : 100 + Q.sel * 20 + SOUND_KNOB[list[i]]; k.el.dataset.knob = k.knob; });
}
function drawPanel() {
  const w = E.row(), box = $('knobs'); box.textContent = ''; knobs = []; hover = -1; panel = panelFor(w);
  for (const b of $('tabs').children) { b.setAttribute('aria-pressed', b.dataset.tab === view.tab); if (b.dataset.tab === 'patterns') b.textContent = drum(w) ? 'nodes' : 'octaves'; }
  const macros = mapsOn(); root.toggleAttribute('data-macros', macros && !view.fold); $('knobs').hidden = macros; $('size').hidden = macros; $('lcd').hidden = macros; $('master').hidden = macros; drawMacroBar();
  if (macros) { drawMacros(); return; }
  if (view.tab === 'sound') {
    const list = ORDER[type(w)] || ORDER[w.kind];
    list.forEach((key, i) => { const css = cell([i % 3 * 2, 4 + Math.floor(i / 3) * 2, 2, 2]), knob = 100 + Q.sel * 20 + SOUND_KNOB[key]; if (key === 'level') return knobs.push(makeKnob(box, { name: 'level', cap: 'c', map: lin(0, 1.5), show: pct, knob, get: () => E.row().level, set: v => { E.row().level = v; E.hearLevel(E.row()); }, base: () => E.row().from.level, small: true }, css)); let [name, cap, map, show] = SOUND[key]; map = map || exp(.03, drum(w) ? 8 : 20); knobs.push(makeKnob(box, { name, cap, map, show: v => show(v, E.row()), knob, get: () => E.row().sound[key], set: v => E.set(E.row(), key, v), base: () => E.row().from.sound[key], ring: true, small: true }, css)); });
  } else if (view.tab === 'patterns') {
    const n = drum(w) ? M.MODE_KEYS.length : C.OCTAVES, list = drum(w) ? 'levels' : 'bands';
    for (let i = 0; i < n; i++) {
      const row = drum(w) ? Math.floor(i / 4) : i < 3 ? 0 : i < 5 ? 1 : 2, wide = drum(w) ? 1.5 : row ? 3 : 2, at = drum(w) ? i % 4 : [0, 1, 2, 0, 1, 0, 1][i], [m, r] = drum(w) ? M.MODE_KEYS[i] : [], hz = () => Math.round(E.row().model.modes.find(q => q.m === m && q.n === r).f) + ' Hz';
      const k = makeKnob(box, { name: drum(w) ? 'node ' + (i + 1) : OCT[i], say: drum(w) ? `Node ${i + 1}: ${m} straight and ${r - 1} round still lines` : `Octave ${OCT[i]}`, map: lin(0, 2), show: v => v < .005 ? 'off' : pct(v), knob: 1000 + Q.sel * 20 + i, get: () => E.row().sound[list][i], set: v => { const w = E.row(); E.setPart(w, i, v); if (!visOf(w).top) { visOf(w).fig = figure(w, w.spot.r); } }, base: () => E.row().from.sound[list][i], pattern: i }, cell([at * wide, 4 + row * 2, wide, 2]));
      k.label = drum(w) ? hz : () => OCT[i].replace(' Hz', '').replace(' kHz', 'k'); knobs.push(k);
    }
  } else if (view.tab === 'room') {      // a row each for the room itself, the overheads and the room mics, with how loud (black) third, as on the sound page. A number is a pair of mics: 1 overheads, 2 room. Their blocks carry the mark the mics have on the floor plan.
    [['walls', 'ceiling', 'close'], [1, 1, 'over'], [2, 2, 'away']].forEach((keys, r) => keys.forEach((key, c) => { const css = cell([c * 2, 4 + r * 2, 2, 2]); const k = key > 0 ? micKnob(box, key, c + 1, css) : whole(box, key, css); if (r) k.el.dataset.mic = r; knobs.push(k); }));
  }
}
const sizer = () => view.tab === 'room' ? { name: 'room size', tag: 'size', map: lin(0, 1), get: () => S.space, set: v => { E.setKit('space', v); plan(); }, text: sizeText } : { name: 'size', map: drum(E.row()) ? exp(15, 110) : exp(15, 61), get: () => E.row().sound.size, set: v => { const w = E.row(); E.set(w, 'size', v); visOf(w).dirty = true; }, text: () => tenths(E.row().sound.size) + ' cm' };
const sizeText = () => `${tenths(E.house.w)} × ${tenths(E.house.d)} m`;
function sync() {
  const w = E.row(), z = sizer(); for (const k of [...knobs, ...masters, ...macroBar, ...sourceKnobs]) syncKnob(k); if (sourcesOpen) paintSources();
  $('size').firstElementChild.textContent = z.tag || z.name; $('sizer').value = clamp(z.map.from(z.get()), 0, 1) * 1000; $('sizer').setAttribute('aria-valuetext', z.text()); $('size').querySelector('b').textContent = z.text();
  const sk = view.tab === 'room' ? 6 : 100 + Q.sel * 20 + 1, ghost = $('size').querySelector('i'); $('size').classList.toggle('mapped', mappedBy(sk) >= 0);
  if (mappedBy(sk) >= 0 && !$('size').hidden) { const inp = $('sizer').getBoundingClientRect(), host = $('size').getBoundingClientRect(), x = heardX(sk, clamp(z.map.from(z.get()), 0, 1)); ghost.hidden = false; ghost.style.left = inp.left - host.left + 6 + x * Math.max(0, inp.width - 12) + 'px'; ghost.style.top = inp.top - host.top + inp.height / 2 + 'px'; } else ghost.hidden = true;
  Q.rows.forEach((w, i) => { if (heardSpot(i).on) visOf(w).dirty = true; }); syncPad(Q.sel); keysOn(); wake();
}
const kitName = k => BEATS[k].name.toLowerCase() + (/drums|timpani/i.test(BEATS[k].name) ? '' : ' kit');
const nameNow = () => Q.own ? Q.own.name : kitName(Q.kit), stateNow = () => Q.own && !L.get(Q.own.id) ? 'not saved' : Q.edited ? 'edited' : '', safe = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
let menu = '';
/* On a Mac an open list belongs to the system, which says only the number of the line that was chosen. So the lines of the kits stay as they are, whatever the host turns meanwhile, until the list is shut: that is when the page hears of the pointer or a key again. */
let reading = false;
$('kitpick').addEventListener('pointerdown', () => { keysOn(); reading = true; }); $('kitpick').addEventListener('change', () => { reading = false; });
for (const ev of ['pointermove', 'pointerdown', 'keydown']) addEventListener(ev, () => { if (reading) { reading = false; keysOn(); } }, true);
function keysOn() {
  const w = E.row(), name = nameNow(), off = stateNow(), own = L.list(), html = (off ? `<option value="" selected>${safe(name)}, ${off}</option>` : '') + (own.length ? '<optgroup label="My kits">' + own.map(r => `<option value="own:${r.id}"${!off && r.id === Q.own?.id ? ' selected' : ''}>${safe(r.name)}</option>`).join('') + '</optgroup>' : '') + KITS.map(([family, keys]) => `<optgroup label="${family}">` + keys.map(k => `<option value="${k}"${!off && !Q.own && k === Q.kit ? ' selected' : ''}>${kitName(k)}</option>`).join('') + '</optgroup>').join('');
  if (reading); else if (html !== menu) $('kitpick').innerHTML = menu = html; else $('kitpick').value = off ? '' : Q.own ? 'own:' + Q.own.id : Q.kit;
  $('undo').disabled = !past.length; $('redo').disabled = !future.length; $('remove').disabled = Q.rows.length < 2;
  $('kits').firstElementChild.textContent = name + (off ? ' *' : ''); if (naming) nameKeys(); $('remove').setAttribute('aria-label', 'Remove ' + rowName(w));
  $('note').children[1].textContent = E.ranged(w) ? midiName(w.low) + '–' + midiName(w.high) : midiName(w.note); const sel = $('note').lastElementChild; if (!sel.options.length) sel.innerHTML = Array.from({ length: 85 }, (_, i) => `<option value="${i + 24}">${midiName(i + 24)}</option>`).join(''); sel.value = w.note;
  const more = $('add').lastElementChild; if (more.options.length) more.value = ''; else more.innerHTML = '<option value="" selected hidden></option>' + both(); more.disabled = !E.hasRoom();
}
let notice = null;                                              // { text, bad, stay }: something that matters more than the usual tips
function tips() { const n = Q.rows.length; $('tips').classList.toggle('fail', !!notice?.bad); $('tips').textContent = notice ? notice.text : `${n < 2 ? 'Key 1 plays' : `Keys 1 to ${Math.min(9, n)} play`} the kit. A to L play the chosen piece from the middle to the edge. ${view.tab === 'room' && !view.fold ? 'Drag a mic to move it, and its partner follows.' : 'Drag the bottom corner to resize the window.'}`; }
function draw() { tips(); drawKit(); drawPanel(); if (!masters.length) masters = ['ring', 'room', 'volume'].map(k => whole($('master'), k, '', true)); drawMacroBar(); sync(); plan(); }

/* ---------- Hitting ---------- */
function strike(i, r, a, o = {}) {
  const w = Q.rows[i], h = E.hit(w, r, a, o); if (i !== Q.sel) pick(i); letHeld(); if (h) { excite(w, r, a, h.force, h.hit); if (view.tab === 'room') ring(w, h.force); } syncPad(i); save(); wake(); return h;
}
function pick(i) { const was = E.row(), last = Q.sel; Q.sel = i; const w = E.row(); syncPad(last); syncPad(i); if (was !== w) { if (panel !== panelFor(w)) drawPanel(); else { hover = -1; for (const k of knobs) k.drop(); bindPadKnobs(); } } if (mapsOn()) drawSources(); letHeld(); sync(); }
const spotIn = (i, e) => { const b = pads[i].getBoundingClientRect(), k = b.width / px(seats[i][2]), { x, y, R } = discOf(Q.rows[i], seats[i]), h = drum(Q.rows[i]) ? R * .92 : R, X = (e.clientX - b.left) / k - x, Y = (e.clientY - b.top) / k - y; return { r: Math.hypot(X, Y) / h, a: Math.atan2(X, -Y) }; };
const down = new Map();
$('pieces').addEventListener('pointerdown', e => {
  const el = e.target.closest('.piece'); if (!el || e.button) return; const i = +el.dataset.i, w = Q.rows[i], s = spotIn(i, e), on = s.r <= (drum(w) ? 1.12 : 1.06), force = e.pointerType === 'pen' && e.pressure > 0 ? clamp(e.pressure * 1.4, .08, 1) : 0;
  const h = strike(i, on ? Math.min(s.r, drum(w) ? 1.08 : 1) : w.spot.r, on ? s.a : w.spot.a, { hold: true, force }); if (h) down.set('p' + e.pointerId, h.id);
});
const lift = k => { if (down.has(k)) { E.letGo(down.get(k)); down.delete(k); } };
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => lift('p' + e.pointerId));
$('pieces').addEventListener('contextmenu', e => { e.preventDefault(); const el = e.target.closest('.piece'); if (el) openBodyMap(+el.dataset.i, e.clientX, e.clientY); });
const allUp = () => { for (const k of [...down.keys()]) lift(k); }; addEventListener('blur', allUp); document.addEventListener('visibilitychange', () => { if (document.hidden) allUp(); });
const SPOTS = { drum: [0, .16, .32, .46, .6, .73, .85, .95, 1.06], cymbal: [.05, .14, .24, .38, .52, .65, .78, .9, 1] };
addEventListener('keydown', e => {
  if (e.target === field) return;      // typing a name plays nothing, and Ctrl+Z undoes the typing
  if (e.key === 'Escape' && learnAt >= 0) { e.preventDefault(); stopLearn(); return; }
  const k = e.key.toLowerCase(); if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? step(future, past) : step(past, future); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('select') || !$('range').hidden) return; const pad = e.target.closest?.('.piece'), w = E.row(), n = 'asdfghjkl'.indexOf(k); let h;
  if (k.length === 1 && n >= 0) { if (e.repeat) return; h = strike(Q.sel, SPOTS[w.kind][n], w.spot.a, { hold: true }); }
  else if (/^[0-9]$/.test(k)) { const i = (+k + 9) % 10, v = Q.rows[i]; if (e.repeat || !v) return; h = strike(i, v.spot.r, v.spot.a, { hold: true }); }
  else if ((pad && (k === 'enter' || k === ' ')) || (k === ' ' && !e.target.closest?.('button,input,[role=slider]'))) { e.preventDefault(); if (e.repeat) return; const i = pad ? +pad.dataset.i : Q.sel, v = Q.rows[i]; h = strike(i, v.spot.r, v.spot.a, { hold: true }); }
  else if (pad && k.startsWith('arrow')) { e.preventDefault(); const i = +pad.dataset.i, v = Q.rows[i], d = .06; if (i !== Q.sel) pick(i); const x = v.spot.r * Math.sin(v.spot.a) + (k === 'arrowright' ? d : k === 'arrowleft' ? -d : 0), y = -v.spot.r * Math.cos(v.spot.a) + (k === 'arrowdown' ? d : k === 'arrowup' ? -d : 0); v.spot = { r: Math.min(drum(v) ? 1.08 : 1, Math.hypot(x, y)), a: Math.atan2(x, -y) }; if (!visOf(v).top) { visOf(v).fig = figure(v, v.spot.r); visOf(v).a = v.spot.a; } syncPad(i); save(); wake(); }
  if (h) { lift('k' + k); down.set('k' + k, h.id); }
});
addEventListener('keyup', e => lift('k' + e.key.toLowerCase()));
$('pieces').addEventListener('click', e => { const el = e.target.closest('.piece'); if (el && !e.detail && !down.size) { const i = +el.dataset.i, w = Q.rows[i]; if (performance.now() - (visOf(w).struck || 0) > 400) strike(i, w.spot.r, w.spot.a); } });      // for screen readers, which click without a pointer or a key
for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, E.wake, { passive: true });

/* ---------- Keys and menus ---------- */
$('undo').addEventListener('click', () => step(past, future)); $('redo').addEventListener('click', () => step(future, past));
$('kitpick').addEventListener('change', e => {
  const kit = e.target.value, own = kit.startsWith('own:'), r = own && L.get(kit.slice(4)); if (!kit || (own && !r)) return keysOn(); remember(); const built = own ? E.loadOwn(r) : E.loadKit(kit);
  if (built === null) { past.pop(); menu = ''; keysOn(); setTimeout(say, 0, r.name, 'cannot be read'); return; } if (!notice?.stay) notice = null; letHeld(); draw(); save(); });
$('add').lastElementChild.addEventListener('change', e => { const [kind, t] = e.target.value.split(':'); if (!t) return; remember(); E.add(kind, t); touched(); letHeld(); draw(); save(); });
/* A pad's name: opening it chooses the pad without hitting it, and picking from it swaps that pad. */
for (const ev of ['pointerdown', 'focusin']) $('pieces').addEventListener(ev, e => { const i = names.indexOf(e.target.closest('.who')); if (i >= 0 && i !== Q.sel) pick(i); });      // both, as not every browser gives a clicked menu the focus
$('pieces').addEventListener('change', e => { const i = names.indexOf(e.target.closest('.who')); if (i < 0) return; const w = Q.rows[i], [kind, t] = e.target.value.split(':'); remember(); Q.sel = i; E.become(w, kind, t); w.vis = null; touched(); letHeld(); draw(); save(); });
/* A menu used with the mouse gives the keyboard back, so the next key plays a drum instead of changing the menu. */
let typed = false; addEventListener('keydown', () => { typed = true; }, true); addEventListener('pointerdown', () => { typed = false; }, true);
$('win').addEventListener('change', e => { if (!typed && e.target.matches('select')) document.activeElement?.blur?.(); });
$('remove').addEventListener('click', () => { remember(); E.remove(E.row()); touched(); letHeld(); draw(); save(); });
$('note').lastElementChild.addEventListener('change', e => { const n = +e.target.value, w = E.row(); remember(); w.note = n; if (E.ranged(w)) { if (n < w.low) w.low = n; if (n > w.high) w.high = n; } touched(); keysOn(); save(); });
const NOTE_OPTS = Array.from({ length: 85 }, (_, i) => `<option value="${i + 24}">${midiName(i + 24)}</option>`).join('');
for (const id of ['rangeLow', 'rangeHigh', 'rangeBase']) $(id).innerHTML = NOTE_OPTS;
const rangeOn = () => $('rangeForm').span.value === 'range', showRangeFields = () => { $('rangeFields').hidden = !rangeOn(); };
function openRange() {
  const w = E.row(), on = E.ranged(w); $('rangeForm').span.value = on ? 'range' : 'one';
  $('rangeLow').value = on ? w.low : w.note; $('rangeHigh').value = on ? w.high : w.note; $('rangeBase').value = w.note; $('rangePoly').checked = !!w.poly; showRangeFields();
  $('range').hidden = false; ($('rangeForm').querySelector('input[name=span]:checked') || $('rangeForm')).focus?.();
}
function closeRange() { $('range').hidden = true; }
$('note').addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); openRange(); }, true);
$('rangeForm').addEventListener('change', e => { if (e.target.name === 'span') showRangeFields(); });
$('range').addEventListener('pointerdown', e => { if (e.target === $('range')) closeRange(); });
$('rangeForm').addEventListener('submit', e => {
  e.preventDefault(); const w = E.row(); remember();
  if (!rangeOn()) { w.low = w.high = -1; w.poly = false; }
  else { let low = +$('rangeLow').value, high = +$('rangeHigh').value, base = +$('rangeBase').value; if (low > high) [low, high] = [high, low]; w.low = low; w.high = high; w.note = clamp(base, low, high); w.poly = $('rangePoly').checked; }
  touched(); keysOn(); save(); closeRange();
});
addEventListener('keydown', e => { if (!$('range').hidden && e.key === 'Escape') { e.preventDefault(); closeRange(); } });
$('pieces').addEventListener('click', e => { const i = lamps.indexOf(e.target.closest('.lamp')); if (i < 0) return; const w = Q.rows[i]; remember(); w.mute = !w.mute; touched(); syncPad(i); sync(); save(); });      // muting is the light in the pad's corner
$('reset').addEventListener('click', () => {
  remember(); if (!$('plan').hidden) { E.resetRoom(); touched(); letHeld(); sync(); plan(); save(); return; }      // on the room tab it resets the room instead
  if (mapsOn()) { Q.maps = Q.maps.filter(o => !(o.src.kind === 'macro' && (o.src.id | 0) === macroAt)); stopLearn(); drawMacros(); save(); return; }
  const w = E.row(); E.reset(w); w.vis = null; touched(); letHeld(); draw(); save(); });
$('tabs').addEventListener('click', e => { const t = e.target.closest('button')?.dataset.tab; if (!t || t === view.tab) return; if (learnAt >= 0) stopLearn(); view.tab = t; letHeld(); draw(); save(); });
$('macroBar').addEventListener('pointerdown', e => { const i = [...$('macroBar').children].indexOf(e.target.closest('.knob')); if (i >= 0) { macroAt = i; if (mapsOn()) drawMacros(); } });
$('macroList').addEventListener('change', e => { const row = e.target.closest('.mapRow'), i = +row?.dataset.i; if (!Q.maps[i] || e.target.tagName !== 'SELECT') return; remember(); Q.maps[i].src = srcFrom(e.target.value); if (Q.maps[i].src.kind === 'macro') macroAt = Q.maps[i].src.id | 0; drawMacros(); sync(); save(); });
$('macroList').addEventListener('input', e => { const row = e.target.closest('.mapRow'), i = +row?.dataset.i; if (!Q.maps[i] || e.target.type !== 'range') return; remember('amount' + i); Q.maps[i].amount = clamp(+e.target.value / 100, -1, 1); row.querySelector('b').textContent = amtText(Q.maps[i].amount); onLcd = ''; paintLcd(performance.now()); save(); });
$('macroList').addEventListener('click', e => { const row = e.target.closest('.mapRow'), i = +row?.dataset.i; if (!Q.maps[i]) return; if (e.target.closest('.drop')) { remember(); if (learnAt === i) stopLearn(); else if (learnAt > i) learnAt--; Q.maps.splice(i, 1); drawMacros(); save(); return; } if (e.target.closest('.learn')) { startLearn(i); return; } });
$('mapMenu').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.spot) return openMap(100 + Q.sel * 20 + +b.dataset.spot, mapX, mapY); const i = b.dataset.macro; if (i === undefined) return; mapTo(i === 'midi' ? 'midi' : +i); });
$('sourcesBar').addEventListener('click', () => { sourcesOpen = !sourcesOpen; drawSources(); });
const hearSource = e => {
  const t = e.target; remember('sources');
  if (t.dataset.lfoWave !== undefined) { Q.lfos[+t.dataset.lfoWave].shape = t.value; paintSources(); save(); return; }
  if (t.dataset.lfoSync !== undefined) { const i = +t.dataset.lfoSync; Q.lfos[i].sync = t.checked; Q.lfos[i].rate = t.checked ? 2 : 1; drawSources(true); save(); return; }
  if (t.dataset.lfoRetrig !== undefined) { Q.lfos[+t.dataset.lfoRetrig].retrig = t.checked; save(); }
};
$('sourcesBody').addEventListener('input', hearSource);
$('sourcesBody').addEventListener('change', hearSource);
$('sourcesBody').addEventListener('pointerdown', e => {
  const cv = e.target.closest('canvas[data-adsr]'); if (!cv || e.button) return; e.preventDefault();
  const i = +cv.dataset.adsr, box = cv.getBoundingClientRect(), env = bodyAdsr(E.row().id), b = adsrBox(env.env[i], box.width, box.height), x = e.clientX - box.left, y = e.clientY - box.top;
  const near = p => Math.hypot(x - p[0], y - p[1]), hit = [['a', b.a], ['d', b.d], ['r', b.r]].sort((p, q) => near(p[1]) - near(q[1]))[0]; if (near(hit[1]) > 14 * u) return;
  try { cv.setPointerCapture(e.pointerId); } catch {} remember('env' + i); envDrag = { i, which: hit[0], cv };
});
$('sourcesBody').addEventListener('pointermove', e => {
  if (!envDrag) return; const { i, which, cv } = envDrag, box = cv.getBoundingClientRect(), env = bodyAdsr(E.row().id), one = env.env[i], b = adsrBox(one, box.width, box.height), x = e.clientX - box.left, y = e.clientY - box.top, t = clamp((x - b.pad) / Math.max(1, box.width - 2 * b.pad), 0, 1) * b.total;
  if (which === 'a') one.a = clamp(t, .001, 8); else if (which === 'd') { one.d = clamp(t - one.a, .001, 8); one.s = clamp(1 - (y - b.pad) / Math.max(1, box.height - 2 * b.pad), 0, 1); } else one.r = clamp(t - one.a - one.d - b.hold, .001, 8);
  Q.adsrs = E.adsrsNow(); paintSources(); for (const k of sourceKnobs) { k.looks = ''; syncKnob(k); } save();
});
const endEnv = () => { envDrag = null; }; $('sourcesBody').addEventListener('pointerup', endEnv); $('sourcesBody').addEventListener('pointercancel', endEnv);
$('size').addEventListener('contextmenu', e => { e.preventDefault(); openMap(view.tab === 'room' ? 6 : 100 + Q.sel * 20 + 1, e.clientX, e.clientY); });
addEventListener('pointerdown', e => { if (!$('mapMenu').hidden && !e.target.closest('#mapMenu')) hideMap(); }, true);
$('sizer').addEventListener('input', e => { const z = sizer(); remember('size' + sizing); z.set(z.map.to(e.target.value / 1000)); touched(); showHeld(z, true); sync(); save(); }); let sizing = 0;
$('sizer').addEventListener('change', () => { sizing++; showHeld(sizer()); });
$('sizer').addEventListener('dblclick', () => { remember(); const w = E.row(); if (view.tab === 'room') E.setKit('space', E.home().space); else E.set(w, 'size', w.from.sound.size); touched(); sync(); plan(); save(); });
$('look').addEventListener('click', () => { view.look = view.look === 'pale' ? 'black' : 'pale'; dress(); save(); });
$('fold').addEventListener('click', () => { view.fold = !view.fold; layout(); draw(); save(); });
$('way').lastChild.addEventListener('change', e => { const on = e.target.value === 'apart'; if (on === !!S.apart) return; remember(); S.apart = on; outsOn(); keysOn(); save(); });
function dress() { root.dataset.look = view.look; T = INKS[view.look]; $('look').setAttribute('aria-label', 'Switch to ' + other()); for (const w of Q.rows) visOf(w).dirty = true; if (masters.length) { sync(); plan(); } if (sourcesOpen) { for (const k of sourceKnobs) { k.looks = ''; syncKnob(k); } paintSources(); } }
/* Pointing at a key, or a mic, makes the display say what it does. */
const other = () => view.look === 'pale' ? 'black' : 'pale', steps = n => n ? n + (n > 1 ? ' steps' : ' step') : 'no more', count = () => Q.rows.length + (Q.rows.length > 1 ? ' pieces' : ' piece');
const SAYS = {
  kits: () => [nameNow(), stateNow() || count()], save: () => ['save', !Q.own || !L.get(Q.own.id) ? 'as your own kit' : Q.edited ? 'your changes' : 'rename, delete'], add: () => ['add', 'a piece'], remove: () => ['remove', rowName(E.row())], note: () => { const w = E.row(); return ['midi note', E.ranged(w) ? midiName(w.low) + '–' + midiName(w.high) + ', base ' + midiName(w.note) : midiName(w.note)]; },
  mute: i => [Q.rows[i]?.mute ? 'muted' : 'mute', Q.rows[i] ? rowName(Q.rows[i]) : ''], reset: () => ['reset', $('plan').hidden ? rowName(E.row()) : 'the room'], undo: () => ['undo', steps(past.length)], redo: () => ['redo', steps(future.length)],
  look: () => ['switch to', other()], fold: () => view.fold ? ['show', 'the knobs'] : ['hide', 'the knobs'], way: () => ['outputs', S.apart ? 'separate' : 'one mix'], over: () => ['overheads', micGap(0).split(' from')[0] + ' away'], away: () => ['room mics', micGap(2).split(' from')[0] + ' away']
};
const keyOf = e => { const el = e.target.closest?.('#keys>.key,.mic,.lamp,#way'); return el ? el.id || (el.dataset.i ? 'mute ' + el.dataset.i : el.classList.contains('far') ? 'away' : 'over') : ''; }, sayer = key => { const [what, i] = key.split(' '), says = () => SAYS[what](i); return { get name() { return says()[0]; }, text: () => says()[1], tip: true }; }, hush = () => { if (held?.tip) { letHeld(); wake(); } };
let told = '', spot = ''; const spotOf = e => e.clientX + ',' + e.clientY; for (const ev of ['pointermove', 'pointerdown', 'pointerup']) addEventListener(ev, e => { spot = spotOf(e); }, { passive: true, capture: true });
$('win').addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || e.buttons) return; const key = keyOf(e); if (key === told) return; told = key; if (spotOf(e) === spot) return;      // the pointer has not moved: the keys changed under it
  key ? showHeld(sayer(key), true) : hush(); });
$('win').addEventListener('pointerleave', () => { told = ''; hush(); });
$('win').addEventListener('focusin', e => { const key = keyOf(e); if (key && byKeys(e.target)) showHeld(sayer(key)); });
$('win').addEventListener('click', e => { const key = keyOf(e); if (/^(mute .*|reset|undo|redo)$/.test(key)) showHeld(sayer(key)); });
for (const id of ['kits', 'note', 'way']) $(id).addEventListener('change', () => showHeld(sayer(id)));

/* ---------- The player's own kits ----------
   The save key turns the keys under the pads into a name and what can be done with it. Everything else goes on working, so a kit can be played while it is being named.
   Typing the kit's own name saves over it, another kit's name replaces that one, and a new name makes a new kit. library.js keeps them. */
const mine = () => Q.own && L.get(Q.own.id), typedName = () => L.clean(field.value);
const namesake = s => { const r = mine(); return r && L.same(r.name, s) ? r : L.named(s); };      // two files can hold kits of the same name, and then the one that is open comes first
const NAMING = { get name() { const s = typedName(); return !s ? 'name your kit' : [...s.normalize('NFD').toUpperCase()].some(c => G57[c]) ? s : 'your kit'; }, text() { const s = typedName(), twin = namesake(s); return naming.sure ? 'delete it?' : !s ? 'then save' : !twin ? 'new kit' : twin !== mine() ? 'name is taken' : Q.edited ? 'save changes' : 'saved'; } };
const say = (name, text, stay) => { showHeld({ name, text: () => text }, stay); $('said').textContent = `${name}, ${text}`; };
const freeName = s => { let name = L.clean(s); for (let i = 2; L.named(name); i++) name = [...L.clean(s)].slice(0, L.LONGEST - 1 - String(i).length).join('').trimEnd() + ' ' + i; return name; };
function nameKeys() {
  const s = typedName(), r = mine(), twin = namesake(s); $('naming').classList.toggle('mine', !!r);
  $('keep').textContent = twin && twin !== r ? 'replace' : r && s && !twin ? 'save new' : 'save'; $('keep').disabled = !s; $('rename').disabled = !s || (twin && twin !== r) || s === r?.name;
  $('scrap').textContent = naming.sure ? 'sure?' : 'delete'; $('scrap').classList.toggle('sure', !!naming.sure);
}
function openNaming(text, focus) { naming = { sure: 0, back: typed }; $('naming').hidden = false; $('win').toggleAttribute('data-naming', true); field.value = text; letHeld(); nameKeys(); if (focus) { field.focus({ preventScroll: true }); field.select(); } paintLcd(performance.now()); }
/* Opened from the keyboard, it gives the keyboard back to the save key. Otherwise the next key plays a drum. */
function closeNaming() { const { back } = naming; clearTimeout(naming.timer); naming = null; field.blur(); $('naming').hidden = true; $('win').removeAttribute('data-naming'); if (back) $('save').focus({ preventScroll: true }); keysOn(); paintLcd(performance.now()); }
const calmDown = () => { if (naming?.sure) { clearTimeout(naming.timer); naming.sure = 0; nameKeys(); paintLcd(performance.now()); } };
/* Say where it went. If nothing would keep it, the kit on the pads is still there, marked as not saved. */
async function report(r, word, before) {
  say(r.name, 'saving', true); if (!notice?.stay) notice = null; tips(); draw(); save(); const where = await r.done;
  if (where === 'nowhere') { if (Q.own?.id === r.id) { Q.own = before; Q.edited = true; } keysOn(); save(); if (!notice?.stay) notice = { bad: true, text: `“${r.name}” is not saved. This browser does not let the page keep anything, and your Claude account could not be reached.` }; }
  else if (where === 'browser' && !notice?.stay) notice = { id: r.id, text: `“${r.name}” is saved in this browser only. Clearing the browser’s data would remove it.` };
  tips(); say(r.name, where === 'account' ? word : where === 'browser' ? 'saved here only' : 'not saved');
}
$('save').addEventListener('click', () => { const r = mine(); openNaming(r ? r.name : freeName(Q.own ? Q.own.name : 'my ' + BEATS[Q.kit].name.toLowerCase()), true); });
$('naming').addEventListener('submit', e => { e.preventDefault(); const name = typedName(), before = Q.own; if (!name) return; const r = L.save(name, E.preset(name), namesake(name)?.id); E.saved(r.id, r.name); closeNaming(); report(r, 'saved', before); });
$('rename').addEventListener('click', () => { const name = typedName(), before = { ...Q.own }; if (!name || !mine()) return; const r = L.rename(Q.own.id, name); Q.own.name = r.name; closeNaming(); report(r, 'renamed', before); });
/* Deleting asks once more, on the same key. What is on the pads stays there, so it can still be saved again. */
$('scrap').addEventListener('click', () => {
  const r = mine(), now = performance.now(); if (!r) return; if (!naming.sure) { field.value = r.name; naming.sure = now; naming.timer = setTimeout(calmDown, 4000); nameKeys(); letHeld(); paintLcd(now); $('said').textContent = `Delete ${r.name}? Press again to delete it.`; return; } if (now - naming.sure < 400) return;      // a double click is one answer, not two
  L.remove(r.id); Q.edited = true; closeNaming(); save(); say(r.name, 'deleted'); });
$('cancel').addEventListener('click', closeNaming);
field.addEventListener('input', () => { calmDown(); letHeld(); nameKeys(); paintLcd(performance.now()); });
$('naming').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeNaming(); } });
/* A saved kit can change behind the one on the pads: by undoing, in another tab, or on another device. */
const plain = kit => JSON.stringify([kit.spill, kit.room, kit.rows.map(({ kind, sound, level, mute, note }) => [kind, sound, level, mute, note])], (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1) : v);
function mend() { if (!Q.own || window.antinode?.boot.late) return; const r = L.get(Q.own.id); if (!r) Q.edited = true; else { Q.own.name = r.name; if (!Q.edited && plain(r.kit) !== plain(E.preset(r.name))) Q.edited = true; } }
L.onchange = () => { mend(); if (notice?.id && L.get(notice.id)?.sent) { notice = null; tips(); } keysOn(); };

/* ---------- The room ----------
   A plan to scale, drummer at the bottom. The floor is dots, and they swell as the sound of each hit passes, 45 times slower than life. */
let FW = 572, FH = 476, lettered = 0; const EDGE = 10, waves = [], mics = [...document.querySelectorAll('.mic')], SLOW = 45;
const scale = () => Math.min((FH - 2 * EDGE) / E.house.d, (FW - 2 * EDGE) / E.house.w), left = () => (FW - E.house.w * scale()) / 2, toPlan = (x, y) => [left() + (x - E.house.x0) * scale(), FH - EDGE - (y - E.house.y0) * scale()], toRoom = (X, Y) => [(X - left()) / scale() + E.house.x0, (FH - EDGE - Y) / scale() + E.house.y0];
const ring = (w, f) => { if (w.at && !calm.matches) { waves.push({ at: w.at, t: performance.now(), f }); if (waves.length > 8) waves.shift(); } };
/* How far a pair of mics is from the snare, or from the first piece if there is no snare. */
const micGap = i => { const w = Q.rows.find(w => type(w) === 'snare') || Q.rows[0]; return Math.min(...[i, i + 1].map(k => Math.hypot(...E.spots[k].map((v, j) => v - w.at[j])))).toFixed(1) + ' m from ' + rowName(w); };
function plan() {
  if ($('plan').hidden) return; E.spots.forEach(([x, y], i) => { const [X, Y] = toPlan(x, y); mics[i].style.left = `calc(${X.toFixed(1)}*var(--u))`; mics[i].style.top = `calc(${Y.toFixed(1)}*var(--u))`; mics[i].classList.toggle('off', !(i < 2 ? S.over * S.room : S.away * S.room)); });
  wake();
}
let floorShown = null;
function paintFloor(now) {                                       // returns whether it had to be drawn
  if ($('plan').hidden) return false; const H = E.house, s = scale(), x0 = left(), x1 = FW - x0, y0 = FH - EDGE - H.d * s, y1 = FH - EDGE, step = 9, cols = Math.max(0, Math.ceil((x1 - 4 - x0) / step - 1)), lines = Math.max(0, Math.ceil((y1 - y0 - 4) / step - 1)), field = new Float32Array(cols * lines), lit = ink(T.lit), z = u * sharp(), plain = [H.w, H.d, FW, FH, gap, S.walls, view.look, lettered].join();
  for (let i = waves.length - 1; i >= 0; i--) if ((now - waves[i].t) / 1000 * 343 / SLOW > Math.hypot(H.w, H.d) * 1.3) waves.splice(i, 1);
  const fronts = waves.flatMap(v => { const r = Math.max(0, now - v.t) / 1000 * 343 / SLOW, [x, y] = v.at, fade = Math.min(1, 1.5 / (.6 + r)) * (.4 + .6 * v.f); return [[x, y, 1], [2 * H.x0 - x, y, H.bounce], [2 * H.x1 - x, y, H.bounce], [x, 2 * H.y0 - y, H.bounce], [x, 2 * H.y1 - y, H.bounce]].map(([a, b, k]) => [...toPlan(a, b), r * s, fade * k * k]); });
  /* Each front only reaches the dots in a thin ring round where it started, so only those are looked at. */
  for (const [a, b, r, k] of fronts) {
    const out = r + 1.2 * 9, near = Math.max(0, r - 2.4 * 9), far2 = out * out, near2 = near * near;
    for (let j = 0; j < lines; j++) { const dy = y1 - step * (j + 1) - b, e = far2 - dy * dy; if (e <= 0) continue; const half = Math.sqrt(e), i0 = Math.max(0, Math.ceil((a - half - x0) / step - 1)), i1 = Math.min(cols - 1, Math.floor((a + half - x0) / step - 1));
      for (let i = i0; i <= i1; i++) { const dx = x0 + step * (i + 1) - a, d2 = dx * dx + dy * dy; if (d2 < near2) continue; const d = (Math.sqrt(d2) - r) / 9; if (d > -2.4 && d < 1.2) field[j * cols + i] += k * Math.exp(-d * d); } }
  }
  const size = field, done = new Set(), kit = []; for (let n = 0; n < size.length; n++) size[n] = size[n] >= .1 ? .9 + 2.4 * Math.min(1, size[n]) : 0;
  for (const w of [...Q.rows].sort((a, b) => a.at[2] - b.at[2])) { const at = w.at.join(); if (done.has(at)) continue; done.add(at); const [X, Y] = toPlan(...w.at); kit.push({ X, Y, r: Math.max(3.5, w.sound.size / 200 * s), tall: type(w) === 'kick' ? w.sound.depth / 100 * s : 0, drum: drum(w), on: w === E.row(), line: 1.6 + 2.4 * Math.round(50 * Math.max(...Q.rows.filter(v => v.at === w.at).map(E.ringing))) / 50 }); }
  /* Like the pads: if nothing has moved, grown or shrunk enough to see, the last picture stays. */
  const looks = [plain, z, ...kit.map(k => Object.values(k))].join('|'), was = floorShown; if (was && was.looks === looks && was.size.length === size.length) { const far = .02 / z, old = was.size; let n = 0; while (n < size.length && Math.abs(size[n] - old[n]) <= far) n++; if (n === size.length) return false; } floorShown = { looks, size };
  const q = D.sheet($('floor').firstChild, FW, FH, z, plain, g => {
    plate(g, FW, FH, 2 * gap); const off = []; for (let j = 0; j < lines; j++) for (let i = 0; i < cols; i++) off.push([x0 + step * (i + 1), y1 - step * (j + 1)]); round(g, off, .85, T.unlit);
    const wall = [], nx = Math.round((x1 - x0) / 6), ny = Math.round((y1 - y0) / 6); for (let i = 0; i <= nx; i++) for (const y of [y0, y1]) wall.push([x0 + (x1 - x0) * i / nx, y]); for (let i = 1; i < ny; i++) for (const x of [x0, x1]) wall.push([x, y0 + (y1 - y0) * i / ny]); round(g, wall, 1.1 + 1.7 * S.walls, T.lit);
    const [X, Y] = toPlan(.05, -.52); g.fillStyle = T.lit; g.font = "500 13px 'Host Grotesk',system-ui,sans-serif"; g.textAlign = 'center'; g.fillText('you', X, Y + 5);
  });
  for (let j = 0, n = 0; j < lines; j++) for (let i = 0; i < cols; i++, n++) if (size[n]) dot(q, x0 + step * (i + 1), y1 - step * (j + 1), size[n], lit); const g = D.show(q);
  for (const k of kit) { g.beginPath(); k.tall ? g.rect(k.X - k.r, k.Y - k.tall / 2, 2 * k.r, k.tall) : g.arc(k.X, k.Y, k.r, 0, TAU); g.fillStyle = k.drum ? T.screen : '#8d9090'; g.fill(); g.lineWidth = k.line; g.strokeStyle = k.on ? T.red : T.lit; g.stroke(); }
  return true;
}
const pieceAt = e => { const b = $('floor').getBoundingClientRect(), k = b.width / FW; let best = -1, gap = 9; Q.rows.forEach((w, i) => { const [X, Y] = toPlan(...w.at), d = Math.hypot((e.clientX - b.left) / k - X, (e.clientY - b.top) / k - Y) / Math.max(12, w.sound.size / 200 * scale()) - w.at[2] * .15; if (d < 1.15 && d < gap) { gap = d; best = i; } }); return best; };
const hitAt = e => { const i = pieceAt(e); if (i >= 0) { const w = Q.rows[i], h = strike(i, w.spot.r, w.spot.a, { hold: true }); if (h) down.set('p' + e.pointerId, h.id); } };
$('floor').addEventListener('pointerdown', e => { if (!e.button && !e.target.closest('.mic')) hitAt(e); });
let micMoves = 0; mics.forEach((el, i) => {
  let drag = null, keyed = 0, wait = 0; const move = (x, y, g) => { remember(g); E.moveMic(i, x, y); touched(); plan(); sync(); save(); };
  el.addEventListener('pointerdown', e => { if (e.button) return; const b = $('floor').getBoundingClientRect(), k = b.width / FW, [X, Y] = toPlan(...E.spots[i]); drag = { k, dx: (e.clientX - b.left) / k - X, dy: (e.clientY - b.top) / k - Y, x: e.clientX, y: e.clientY, on: false, g: 'mic' + ++micMoves }; try { el.setPointerCapture(e.pointerId); } catch {} });
  el.addEventListener('pointermove', e => { if (!drag || (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4)) return; drag.on = true; const b = $('floor').getBoundingClientRect(); move(...toRoom((e.clientX - b.left) / drag.k - drag.dx, (e.clientY - b.top) / drag.k - drag.dy), drag.g); });
  el.addEventListener('pointerup', e => { const d = drag; drag = null; if (d && !d.on) { hitAt(e); setTimeout(() => lift('p' + e.pointerId), 90); } }); el.addEventListener('pointercancel', () => { drag = null; });      // a click goes through to whatever is under the mic
  el.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); const s = e.shiftKey ? .5 : .1; move(E.spots[i][0] + d[0] * s, E.spots[i][1] + d[1] * s, 'mickey' + (keyed = keyed || ++micMoves)); clearTimeout(wait); wait = setTimeout(() => { keyed = 0; }, 350); });
});

/* ---------- Size of the window ---------- */
/* Steps and gaps are rounded to whole screen pixels, so that no gap comes out a pixel wider than the next at sizes in between. */
const FULL = 20 * STEP + 4, HALF = 12 * STEP + 4, TALL = 11 * STEP + 40;
function layout() {
  const W = innerWidth, stack = W < 620 && innerHeight > W; root.toggleAttribute('data-stack', stack); root.toggleAttribute('data-fold', view.fold && !stack);
  const dpr = devicePixelRatio || 1, whole = (v, f = Math.round) => Math.max(1, f(v * dpr + (f === Math.floor ? .001 : 0))) / dpr; let s, s2, g;
  if (stack) { g = whole(4 * W / (8 * STEP + 4)); s = (W - g) / 12; s2 = (W - g) / 8; } else { const z = Math.max(.35, Math.min(view.zoom, (W - 44) / (view.fold ? HALF : FULL), Math.max(300, innerHeight - 32) / TALL)); s = s2 = whole(STEP * z, Math.floor); g = whole(4 * z); }
  u = s / STEP; u2 = s2 / STEP; gap = g / u; gap2 = g / u2; dial = (1.5 * s2 - 5 * g) / 52; row2 = stack ? .875 * STEP : STEP; FW = px(12); FH = px(10); for (const [k, v] of Object.entries({ s, z: s2, g })) root.style.setProperty('--' + k, v.toFixed(4) + 'px');
  root.style.setProperty('--u', u.toFixed(4) + 'px'); root.style.setProperty('--v', u2.toFixed(4) + 'px'); $('fold').setAttribute('aria-label', view.fold ? 'Show the knobs' : 'Hide the knobs'); for (const id of ['save', 'add', 'remove', 'note', 'look', 'fold']) view.fold ? $(id).title = { save: 'Save this kit as your own', add: 'Add a piece', remove: 'Remove this piece', note: 'MIDI note', look: 'Pale or black', fold: 'Show the knobs' }[id] : $(id).removeAttribute('title');      // folded, there is no display to explain them
  $('grip').setAttribute('aria-valuenow', Math.round(u * 100)); $('grip').setAttribute('aria-valuetext', pct(u));
}
{ let from = null; const g = $('grip'), set = z => { view.zoom = clamp(z, .6, 2); layout(); redraw(); save(); };
  g.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); const b = $('win').getBoundingClientRect(); from = { cx: b.left + b.width / 2, w: view.fold ? HALF : FULL, off: e.clientX - b.right }; try { g.setPointerCapture(e.pointerId); } catch {} });
  g.addEventListener('pointermove', e => { if (from) set((e.clientX - from.off - from.cx) * 2 / from.w); }); g.addEventListener('pointerup', () => { from = null; }); g.addEventListener('pointercancel', () => { from = null; });
  g.addEventListener('dblclick', () => set(1)); g.addEventListener('keydown', e => { const d = { ArrowRight: .05, ArrowUp: .05, ArrowLeft: -.05, ArrowDown: -.05 }[e.key]; if (d) { e.preventDefault(); set(u + d); } }); }
let wide = innerWidth;                                          // a phone's keyboard makes the page shorter, not narrower, and nothing should move for that
function redraw() { for (const w of Q.rows) visOf(w).dirty = true; sync(); plan(); }
addEventListener('resize', () => { if (document.activeElement === field && innerWidth === wide) return; wide = innerWidth; const was = root.hasAttribute('data-stack'); layout(); was === root.hasAttribute('data-stack') ? redraw() : draw(); });

/* ---------- Frame loop: runs only while something moves ---------- */
let raf = 0, tick = 0, cost = 0, skipped = 0, began = 0, chained = false, beat = 0, pace = 1000 / 60, quiet = 0;
const onward = () => { chained = true; raf = requestAnimationFrame(frame); }, wake = () => { if (!raf) { clearTimeout(tick); chained = false; raf = requestAnimationFrame(frame); } };
/* How long a whole frame takes, with what the browser does after this code is done: a note to itself, which arrives once the picture is out. */
const timed = new MessageChannel(); timed.port1.onmessage = () => { cost += (performance.now() - began - cost) * .15; };
const humOf = w => Math.round(E.ringing(w) * 50) / 50;
/* A fast screen asks for 120, 144 or even 240 pictures a second, which cost that much more and look the same. pace is how long the screen leaves between two,
   and each how many of them go by for every one drawn: whichever comes nearest to 60 a second with even gaps.
   Where drawing takes most of the time there is, more are left out, to leave the rest for playing. */
function frame(now) {
  raf = 0; if (chained && now - beat > 1) pace += (now - beat - pace) * .1; beat = now; const each = Math.max(1, Math.round(1000 / 60 / pace - .01));
  if (skipped < each * Math.min(3, Math.floor(cost / 12)) + (chained ? each - 1 : 0)) { skipped++; return onward(); } skipped = 0;
  began = performance.now(); timed.port2.postMessage(0); const room = !$('plan').hidden, still = calm.matches; let busy = room && waves.length > 0, drawn = false;
  Q.rows.forEach((w, i) => { const v = visOf(w); if (!room && !still && (swing(w, now) || now - v.wave < 420)) { busy = v.dirty = true; } if (v.dirty && !room && pads[i]) { v.dirty = false; if (paintPad(i, now)) drawn = true; } const h = humOf(w); if (pads[i] && v.hum !== h) { v.hum = h; lamps[i].style.setProperty('--hum', h); } });
  lcdNext = 0; if (!view.fold || root.hasAttribute('data-stack')) paintLcd(began); if (paintFloor(now)) drawn = true;
  /* Late in a ring, one frame after another comes out the same. After three of those it only looks in twenty times a second, until something moves again. Nor does the mark on the display need more than a look when it is due. */
  quiet = drawn ? 0 : quiet + 1; if (busy && quiet < 3) return onward();
  const rest = Math.min(busy ? 50 : Infinity, lcdNext ? Math.max(8, lcdNext + 1 - performance.now()) : Infinity); if (rest < Infinity) { clearTimeout(tick); tick = setTimeout(wake, rest); }
}
E.onsound = () => { if (!raf && Q.rows.some(w => visOf(w).hum !== humOf(w))) wake(); };      // the engine reports many times a second, even in silence

/* ---------- Start ---------- */
const take = d => { if (!d) return false; const v = d.view || {}; if (INKS[v.look]) view.look = v.look; if (['sound', 'patterns', 'room', 'maps', 'macros'].includes(v.tab)) view.tab = v.tab === 'macros' ? 'maps' : v.tab; if (typeof v.fold === 'boolean') view.fold = v.fold; if (typeof v.zoom === 'number' && isFinite(v.zoom)) view.zoom = clamp(v.zoom, .6, 2); return E.restore(d); };
let kept = null; try { kept = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
if (!take(kept)) E.loadKit('rock'); mend();
layout(); dress(); draw(); showHeld({ name: 'antinode', text: nameNow });
/* The picture first, then the sound, so that something is there to look at as soon as can be. */
requestAnimationFrame(() => setTimeout(() => E.start().catch(() => { notice = { bad: true, stay: true, text: 'This browser cannot play sound from a page. Open the window in a current version of Chrome, Safari, Firefox or Edge.' }; tips(); })));
{ const link = $('font'), on = () => { link.media = 'all'; document.fonts?.ready.then(() => { lettered++; plan(); }); }; link.sheet ? on() : link.addEventListener('load', on); }      // the typeface may come late, or not at all, and nothing waits for it
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ ...all(), naming: naming && field.value })); hot?.ready?.(d => { if (take(d)) { mend(); layout(); dress(); draw(); if (typeof d.naming === 'string') openNaming(d.naming); } });
window.__window = { E, view, strike, drawKit, visOf };
}
