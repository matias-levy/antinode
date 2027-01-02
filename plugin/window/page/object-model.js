/* A struck body that is not a particular instrument.
   One engine: an exciter, a matrix of modes whose pitches follow a ratio and a rotation, and a dense metallic top.
   Nothing here is a skin, a bar or a plate. Those can be suggested by setting the matrix, and so can bodies that cannot exist.

   Pitch of mode (i,j): f = pitch * ratio^i * (ratio * rotate)^j
   ratio 2 and rotate 1 is a harmonic stack. Other values stretch or fold the matrix into inharmonic bodies.
   The 12 node knobs set the level of 12 groups of that matrix.
   Metal crowds the body: near 0 the matrix stays sparse, like a bell or a tin; toward 1 hundreds of close partials, twins that beat, and a long blooming wash fill in, until it can stand in for a cymbal.
   A second matrix, parallel combs and a diffuser sit on the same body, and stay quiet until they are turned up. */
(function (root) {
'use strict';
const TAU = Math.PI * 2, KEYS = 12, COLS = 8, ROWS = 6, METAL = 28, TAPS = 18, CROWD = 240, COLS2 = 6, ROWS2 = 4, COMBS = 4, COMB_PEAKS = 7, MORE = 100;
const OBJECTS = { body: { name: 'Experimental body', hit: .42, d: .36 } };

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const groupOf = (i, j) => Math.min(KEYS - 1, i + j);
const groupOfF = (f, pitch) => Math.min(KEYS - 1, Math.max(0, Math.floor(Math.log(Math.max(f, pitch) / pitch) / Math.LN2 * 1.15)));
const dampOf = (damp, f) => 1 + damp * damp * (7 + .04 * f / (1 + f / 3500));

/* Every mode of one body: pitch, decay and which node knob owns it. Depends on the body only, not on the hit. */
function buildObject(p) {
  const pitch = clamp(p.size, 40, 800), ratio = clamp(p.ratio, .5, 4), rotate = clamp(p.rotate, .25, 2.5), metal = clamp(p.metal, 0, 1), damp = clamp(p.muffle, 0, 1), levels = p.levels || [];
  const pitch2 = clamp(p.pitch2 ?? 270, 40, 800), ratio2 = clamp(p.ratio2 ?? 1.5, .5, 4), rotate2 = clamp(p.rotate2 ?? 1, .25, 2.5), mix2 = clamp(p.mix2 ?? 0, 0, 1), comb = clamp(p.comb ?? 0, 0, 1), feedback = clamp(p.feedback ?? .55, 0, 1), diffuse = clamp(p.diffuse ?? 0, 0, 1), spread = clamp(p.spread ?? .4, 0, 1);
  const rnd = rng(17), modes = [], crowd = metal * metal, ring = 1 - .48 * crowd;
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const f = pitch * Math.pow(ratio, i) * Math.pow(ratio * rotate, j) * (1 + (rnd() - .5) * .004);
    if (f < 20 || f > 16000) continue;
    const g = groupOf(i, j), lev = levels[g] != null ? levels[g] : 1;
    const alpha = (1.6 + .011 * f) * dampOf(damp, f) * (1 + .18 * j) * ring;
    modes.push({ i, j, f, alpha, lev, group: g, axis: rnd() * TAU });
  }
  const extra = Math.round(crowd * CROWD), twins = metal > .55 ? Math.round((metal - .55) / .45 * extra) : 0, lo = Math.max(pitch * .92, 55), hi = 14000;
  for (let k = 0; k < extra; k++) {
    const u = (k + .5) / extra, f = lo * Math.pow(hi / lo, Math.pow(u, .62)) * (1 + (rnd() - .5) * (.008 + .03 * metal));
    const g = groupOfF(f, pitch), lev = levels[g] != null ? levels[g] : 1;
    const alpha = (.42 + .0024 * f) * dampOf(damp, f) * (1.18 - .78 * metal) * (1 + .14 * u);
    if (f >= 20 && f <= 16000) modes.push({ i: COLS + k, j: 0, f, alpha, lev, group: g, axis: rnd() * TAU }); else rnd();
  }
  for (let k = 0; k < twins; k++) {
    const q = modes.find(m => m.i === COLS + k); if (!q) { rnd(); rnd(); rnd(); continue; }
    const f = q.f * (1 + (rnd() < .5 ? -1 : 1) * (.0035 + .012 * rnd()));
    modes.push({ i: q.i, j: 1, f, alpha: q.alpha * 1.04, lev: q.lev, group: q.group, axis: rnd() * TAU });
  }
  if (mix2 > 0) for (let j = 0; j < ROWS2; j++) for (let i = 0; i < COLS2; i++) {
    const f = pitch2 * Math.pow(ratio2, i) * Math.pow(ratio2 * rotate2, j) * (1 + (rnd() - .5) * .004);
    if (f < 20 || f > 16000) { rnd(); continue; }
    const g = groupOf(i, j), lev = (levels[g] != null ? levels[g] : 1) * mix2;
    const alpha = (1.5 + .01 * f) * dampOf(damp, f) * (1 + .16 * j) * ring;
    modes.push({ i: MORE + i, j, f, alpha, lev, group: g, axis: rnd() * TAU });
  }
  if (comb > 0) for (let c = 0; c < COMBS; c++) {
    const f0 = pitch * (1.35 + .55 * c) * (0.85 + .3 * spread) * (1 + (rnd() - .5) * .01);
    for (let k = 1; k <= COMB_PEAKS; k++) {
      const f = f0 * k; if (f < 20 || f > 16000) continue;
      const g = groupOfF(f, pitch), lev = (levels[g] != null ? levels[g] : 1) * comb * (.55 + .45 * feedback);
      const alpha = (1.1 + .0035 * f) * dampOf(damp, f) * (1.35 - .9 * feedback);
      modes.push({ i: MORE + 40 + c, j: k, f, alpha, lev, group: g, axis: rnd() * TAU });
    }
  }
  const body = { p: { ...p, size: pitch, ratio, rotate, metal, muffle: damp, pitch2, ratio2, rotate2, mix2, comb, feedback, diffuse, spread }, modes, main: modes[0] || { f: pitch, alpha: 4 }, ref: 1, top: modes.reduce((x, q) => Math.max(x, q.f), pitch) };
  const probe = strike(body, { r: OBJECTS.body.hit, angle: 0, force: .75, seed: 5, raw: true });
  let e = 0; for (const q of probe.parts) e += (q.L * q.L + q.R * q.R) / 2;
  body.ref = 1 / Math.sqrt(e || 1e-12);
  return body;
}

/* One hit. r is 0 at the centre and 1 at the edge. Returns parts the sine bank can play, the same form as a drum. */
function strike(body, hit) {
  const p = body.p, rnd = rng(hit.seed || (Math.random() * 1e9)), metal = p.metal, crowd = metal * metal;
  const v = Math.max(.02, hit.force), r = Math.min(hit.r, .985), ang = hit.angle;
  const swing = (hit.raw ? 1 : body.ref * .31) * Math.pow(v / .75, 1.15);
  const contact = .0042 * Math.pow(v / .75, -.28) * (1 - .25 * r * r) * (1 - .38 * crowd), fc = .59 / contact;
  const push = f => Math.pow(1 + (f / fc) ** 2, -.7);
  const parts = []; let E = 0;
  for (const q of body.modes) {
    const plate = q.i >= COLS && q.i < MORE, other = q.i >= MORE && q.i < MORE + 40, comb = q.i >= MORE + 40;
    const radial = plate || comb ? (.42 + .58 * r) * (.55 + .45 * Math.min(1, q.f / (body.p.size * 6))) : other ? Math.pow(.3 + .7 * r, (q.i - MORE) / 3) * Math.pow(1.04 - .5 * r, q.j / 2) : Math.pow(.28 + .72 * r, q.i / 3) * Math.pow(1.05 - .55 * r, q.j / 2);
    const spin = plate || comb ? (q.j ? Math.sin(q.i * (ang - q.axis)) : Math.cos((ang - q.axis) * (1 + q.i % 5))) : (other ? q.i - MORE : q.i) ? Math.cos((other ? q.i - MORE : q.i) * (ang - q.axis)) : 1;
    const bright = plate ? (.28 + .72 * metal) * (.38 + .62 * r) * Math.pow(Math.max(q.f, 40) / body.p.size, .08 + .18 * metal) : comb ? (.4 + .6 * r) : 1 + crowd * Math.min(1.8, q.f / 1100);
    const g = swing * q.lev * radial * spin * push(q.f) * bright / (1 + (plate || comb ? .04 : .12 * (other ? q.i - MORE : q.i) + .18 * q.j));
    const eng = g * g; E += eng;
    const pick = TAU * q.f * Math.sqrt(1 + (140 / q.f) ** 2);
    const L = g * pick * (.72 + .28 * Math.cos(ang + .38)), R = g * pick * (.72 + .28 * Math.cos(ang - .38));
    const bloom = plate ? metal * (.01 + .055 * Math.min(1, q.f / 4500)) : crowd * .012 * Math.min(1, q.f / 2000);
    const smear = hit.raw ? 0 : p.diffuse * p.spread * (.002 + .018 * rnd()) * (0.35 + .65 * Math.min(1, q.f / 3000));
    parts.push({ f: q.f, alpha: q.alpha, L, R, up: g * pick * .55, round: g * pick * .48, phase: 0, delay: smear, onset: Math.min(contact * .5, .22 / q.f) + bloom, sus: 1, kind: 0, w: eng, g, mode: q });
  }
  for (const q of parts) q.w /= E || 1;
  const unit = hit.raw ? 0 : .22 * Math.pow(v / .75, 1.25);
  if (unit) {
    if (metal > 0) {
      const wash = METAL + Math.round(crowd * 56), lo = Math.max(body.top * (.55 - .28 * metal), 280 + 620 * (1 - metal)), hi = 9800 + 2200 * metal;
      for (let i = 0; i < wash; i++) {
        const f = lo * Math.pow(hi / lo, (i + rnd()) / wash), g = unit * metal * (.11 + .14 * crowd) * (.5 + .7 * r) * Math.pow(lo / f, .22 + .13 * (1 - metal)) * (.45 + rnd()), pan = rnd() - .5, sg = rnd() < .5 ? -1 : 1;
        parts.push({ f, alpha: (2.4 + .007 * f) * (1.25 - .9 * metal) * (1 + p.muffle), L: sg * g * (1 - pan * .5), R: sg * g * (1 + pan * .5), up: g, round: g, phase: 0, delay: p.diffuse * p.spread * .012 * rnd(), onset: metal * (.018 + .07 * f / 9000), sus: .22 + .7 * metal, kind: 1, w: 0, g: 0, mode: null });
      }
    }
    if (p.diffuse > 0) {
      const copies = 6 + Math.round(p.spread * 6);
      for (let i = 0; i < copies; i++) {
        const f = 380 * Math.pow(16, (i + rnd()) / copies), g = unit * p.diffuse * (.08 + .1 * p.spread) * (.4 + rnd()), pan = rnd() - .5, sg = rnd() < .5 ? -1 : 1;
        parts.push({ f, alpha: 3.2 + .01 * f * (1 + p.muffle), L: sg * g * (1 - pan * .5), R: sg * g * (1 + pan * .5), up: g, round: g, phase: 0, delay: p.diffuse * (.006 + .028 * p.spread * (i + 1) / copies), onset: .004 + .02 * p.spread, sus: .4, kind: 1, w: 0, g: 0, mode: null });
      }
    }
    const near = .7 + .4 * r;
    for (let i = 0; i < TAPS; i++) {
      const u = (i + rnd()) / TAPS, f = 420 * Math.pow(18, u), g = unit * near * .09 * Math.pow(v / .75, .4) * (.4 + rnd()) * (1 - .35 * crowd), pan = rnd() - .5, sg = rnd() < .5 ? -1 : 1;
      parts.push({ f, alpha: 6.9 / (.018 + .01 * rnd()), L: sg * g * (1 - pan), R: sg * g * (1 + pan), up: g, round: g, phase: 0, delay: 0, onset: 0, sus: 0, kind: 3, w: 0, g: 0, mode: null });
    }
  }
  return { parts, glide: p.glide * Math.pow(v, 1.15) * .55 * (1 - .55 * crowd), hold: 0, contact };
}

const STRIDE = 11;
function pack(parts, level = 1) {
  const out = new Float32Array(parts.length * STRIDE); let o = 0;
  for (const q of parts) { out[o] = q.f; out[o + 1] = q.alpha; out[o + 2] = q.L * level; out[o + 3] = q.R * level; out[o + 4] = q.phase; out[o + 5] = q.delay; out[o + 6] = q.onset; out[o + 7] = q.kind; out[o + 8] = q.w; out[o + 9] = q.up * level; out[o + 10] = q.round * level; o += STRIDE; }
  return out;
}

const api = { OBJECTS, KEYS, COLS, ROWS, buildObject, strike, pack, STRIDE };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ObjectModel = api;
})(typeof self !== 'undefined' ? self : this);
