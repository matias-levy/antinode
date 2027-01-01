/* The room and its microphones. A box-shaped room, a place in it for every drum and cymbal, and three sets of mics:
   one close to each drum, a pair overhead and a pair out in the room.
   Straight paths and the first bounce off each wall, floor and ceiling are worked out exactly, mic by mic. Later bounces are too many to
   follow, so they are scattered in time at the rate a room this size gives, and fade as the walls and the air soak them up. */
(function (root) {
'use strict';
const C0 = 343, TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rng = s => () => { s *= 16807; const top = Math.floor(s / 2147483648); s = s - top * 2147483648 + top; if (s >= 2147483647) s -= 2147483647; return s / 2147483647; };      // times 16807, less all the 2147483647s that fit: 2^31 is one more than that, so its top half can simply be added to its bottom half

/* Metres from the snare, as seen from the drum stool: x to the right, y away from you, z up. */
const PLACES = {
  snare: [0, 0, .65], tom: [.1, .45, .8], floor: [.62, .05, .6], kick: [.32, .42, .3], timp: [-.3, .95, .8], conga: [-.75, .1, .75], frame: [-.6, .5, 1],
  hat: [-.42, .22, .95], crash: [-.32, .85, 1.35], ride: [.85, .62, 1.1], splash: [.2, .9, 1.3], china: [1.05, .15, 1.35],
  body: [.55, .55, .85]
};
/* How strongly each drum carries through the room against a snare with the same close-mic level. Measured on three kits in their overheads. Timpani, conga and frame drum are guesses, and the cymbals are as loud in the room as in ten recorded kits. */
const CARRY = { snare: 1, tom: .58, floor: .4, kick: .17, timp: .6, conga: .6, frame: .6, hat: .409, crash: .257, ride: .359, splash: .297, china: .399, body: .5 };
/* A close mic hears a drum's ring far better than it hears the stick on it, and a mic in the room does not: how many times as loud the tap, the wires and the crowded top are out there, against the ring. From the same ten kits. */
const AIR_OF = { snare: .596, tom: 2.51, floor: 2, kick: 5.01 };
/* How much of each side of a cymbal is also heard on the other. */
const BLEND = { hat: .38, ride: .42, crash: .12, splash: .12, china: .12 };
const SPILL = { hat: .5, ride: .4, crash: .2, splash: .2, china: .2 };      // cymbals mostly reach the overheads; this much gets into the close mics
const MIDDLE = .2;                                               // the kit's middle, which the mic pairs straddle

/* What the walls soak up, octave by octave from 63 Hz to 16 kHz. The middle row gives the ring times measured in three drum studios. */
const SOFT = [.2, .3, .5, .66, .72, .75, .75, .75, .75], USUAL = [.095, .11, .157, .25, .28, .29, .29, .29, .29], HARD = [.06, .06, .07, .08, .085, .09, .09, .1, .1];
const AIR = [0, 0, .0003, .0006, .001, .002, .006, .02, .05];    // and the air, per metre
const LOW = 2.1, LONG = 1.35, SHARE = .36;                      // real rooms with a kit in them ring about a third longer than the sum gives, and their echo is not wholly different left and right: both from ten recorded kits
const EDGES = [120, 350, 1000, 3000, 7000], PICK = [[0, 1], [2], [3, 4], [5], [6], [7, 8]];

/* ceiling: halfway is the usual height for a room this size; all the way down is 2.1 m, all the way up two and a half times the usual. */
function room({ size = .4, walls = .5, ceiling = .5 } = {}) {
  const w = 2.9 * Math.pow(16 / 2.9, size), d = w * 1.17, usual = 2.25 * Math.pow(7 / 2.25, Math.max(0, size * 1.12 - .12)), h = ceiling < .5 ? LOW * Math.pow(usual / LOW, ceiling * 2) : usual * Math.pow(2.5, ceiling * 2 - 1), back = Math.min(1.7, d * .3);
  const mix = walls < .5 ? (a, i) => SOFT[i] * Math.pow(USUAL[i] / SOFT[i], walls * 2) : (a, i) => USUAL[i] * Math.pow(HARD[i] / USUAL[i], walls * 2 - 1), soak = USUAL.map(mix);
  const V = w * d * h, S = 2 * (w * d + w * h + d * h), t60 = soak.map((a, i) => LONG * .161 * V / (-S * Math.log(1 - a) + 4 * AIR[i] * V));
  return { w, d, h, x0: MIDDLE - w / 2, x1: MIDDLE + w / 2, y0: -back, y1: d - back, V, S, soak, t60, ring: (t60[3] + t60[4]) / 2, bounce: Math.sqrt(1 - (soak[3] + soak[4] + soak[5]) / 3) };
}
/* Where the four mics end up: pairs given as [half the gap between them, distance in front of the snare], kept inside the walls. */
function mics(R, over, far) {
  const pair = ([gap, y], z) => [-1, 1].map(s => [clamp(MIDDLE + s * gap, R.x0 + .2, R.x1 - .2), clamp(y, R.y0 + .2, R.y1 - .2), z]);
  return [...pair(over, Math.min(1.85, R.h - .2)), ...pair(far, Math.min(1.5, R.h - .5))];
}
/* Every way the sound of one drum or cymbal reaches the four far mics: straight, and off each of the six surfaces.
   Flat list of [which of its two signals, mic, delay in seconds, loudness]. A drum's signals are what it sends upward and what it sends
   all round. A cymbal's are its left and right sides. The overheads point down and hear little from above and behind.
   Mics 4 and 5 are the overheads again, for a cymbal's straight path only: that is where a cymbal is mostly heard, so it is not part of the room. */
function paths(R, spots, at, drum) {
  const out = [], [x, y, z] = at, from = [[x, y, z, 1], [2 * R.x0 - x, y, z, R.bounce], [2 * R.x1 - x, y, z, R.bounce], [x, 2 * R.y0 - y, z, R.bounce], [x, 2 * R.y1 - y, z, R.bounce], [x, y, -z, R.bounce], [x, y, 2 * R.h - z, R.bounce]];
  spots.forEach((m, i) => from.forEach(([a, b, c, g], k) => {
    const dx = m[0] - a, dy = m[1] - b, dz = m[2] - c, r = Math.max(.35, Math.hypot(dx, dy, dz)), aim = i < 2 ? .5 + .5 * dz / r : 1;
    out.push(drum ? (k || i > 1 ? 1 : 0) : i & 1, drum || k || i > 1 ? i : 4 + i, r / C0, g * aim / r);
  }));
  return Float32Array.from(out);
}
/* The rest of the room, for the page to convolve with: echoes arriving ever more thickly, 4 pi c^3 t^2 / V of them a second,
   each weaker by the distance it has come. */
/* It is made in small pieces, so that a page can do other things in between; `tail` makes it in one go. */
const tail = (R, rate) => { const g = pieces(R, rate); let s = g.next(); while (!s.done) s = g.next(); return s.value; };
function* pieces(R, rate) {
  const T = PICK.map(k => k.reduce((s, i) => s + R.t60[i], 0) / k.length), sec = clamp(Math.max(...T.slice(1)) * .95, .15, 4), n = Math.ceil(sec * rate), first = Math.cbrt(7 * 3 * R.V / (4 * Math.PI)) / C0, many = 4 * Math.PI * C0 ** 3 / R.V / rate, full = rate / Math.sqrt(many), even = Math.sqrt(many) / C0 * 1.2247, out = [], rest = new Float32Array(n), part = new Float32Array(n);
  // Once there is an echo in every sample (from `full` on) they grow in number just as fast as they fade, so from there it is even. (It is 3 dB below where a perfect join would put it. The rooms were matched to recordings as they are, so it stays.)
  for (let c = 0; c < 2; c++) {
    const r = rng(77 + c * 1013), sum = new Float32Array(n), i0 = Math.min(n - 1, Math.round(first * rate));
    for (let i = i0; i < n; i++) {
      if (!(i % 12000)) yield;
      if (i >= full) { rest[i] = even * (r() + r() - r() - r()); continue; }
      const t = i / rate, far = 1 / (C0 * t); rest[i] = r() < many * t * t ? (r() < .5 ? -far : far) : 0;
    }
    yield;
    for (let b = 0; b < T.length; b++) {
      const low = b < EDGES.length ? steep(rest, EDGES[b], rate, part, i0) : rest, k = 6.91 / T[b] / rate, end = Math.round(n * .85);
      yield;
      const fall = Math.exp(-k); let g = Math.exp(-k * i0);
      for (let i = i0; i < n; i++, g *= fall) sum[i] += low[i] * (i > end ? g * (.5 + .5 * Math.cos(Math.PI * (i - end) / (n - end))) : g);
      if (low !== rest) for (let i = i0; i < n; i++) rest[i] -= low[i];
      yield;
    }
    out.push(sum);
  }
  const [L, Rt] = out, own = Math.sqrt(1 - SHARE * SHARE); for (let i = 0; i < n; i++) { const l = L[i], r = Rt[i]; L[i] = l * own + r * SHARE; Rt[i] = r * own + l * SHARE; }
  return out;
}
function steep(x, f, rate, y, from) {                                // two Butterworth low-passes in a row, from where the sound starts
  const w = Math.tan(Math.PI * f / rate), k = 1 / (1 + Math.SQRT2 * w + w * w), b = w * w * k, a1 = 2 * (w * w - 1) * k, a2 = (1 - Math.SQRT2 * w + w * w) * k;
  let z1 = 0, z2 = 0, z3 = 0, z4 = 0; for (let i = from; i < y.length; i++) { const v = b * x[i], o = v + z1, u = b * o, q = u + z3; z1 = v + v - a1 * o + z2; z2 = v - a2 * o; z3 = u + u - a1 * q + z4; z4 = u - a2 * q; y[i] = q; }
  return y;
}

/* How far each set of faders is turned up when they read 100%, and how much of the room's wash that lets in. The overheads face the kit, so they take in a third of it. */
const GAIN = { over: .6, room: .4 };
/* wet turns all of it up or down together, down to the close mics and the cymbals' overheads alone. */
const faders = ({ close, over, room, wet = 1 }) => ({ close, straight: over * GAIN.over, over: wet * over * GAIN.over, room: wet * room * GAIN.room, tail: wet * Math.hypot(over * GAIN.over / Math.sqrt(3), room * GAIN.room) });

/* How far left (-1) or right (1) an engineer turns each close mic. Kick and snare stay in the middle, toms run from left to right, hand drums sit a little to their side, and cymbals are placed by where they hang. */
const sideOf = (t, x, drum) => { const to = (v, m) => Math.max(-m, Math.min(m, v)); return !drum ? to(x * .6, .6) : t === 'kick' || t === 'snare' ? 0 : to(t === 'tom' ? (x - .4) * .9 : t === 'floor' ? .3 + (x - .62) * .4 : x * .3, .45); };
/* Which output each piece has when every one has its own, from 1: bass drum, snare, five toms, hi-hats, two crashes, ride, any other cymbal. Kit::outs() in kit.cpp says why, and is the same. */
const CYMS = { hat: [8], crash: [9, 10, 12], ride: [11, 12], splash: [12], china: [12] }, SKINS = { kick: [1], snare: [2] }, TOMS = [3, 4, 5, 6, 7], ELSE = [[12, 10, 11, 9, 7, 6, 5, 4, 3, 2, 1, 8], [7, 6, 5, 4, 3, 2, 1, 12, 10, 11, 9, 8]];
function outsOf(types) {
  const used = new Set(), out = types.map(() => 0), seek = (i, list) => { const n = list.find(n => !used.has(n) || (n === 8 && types[i] === 'hat')); if (n) { used.add(n); out[i] = n; } };
  types.forEach((t, i) => seek(i, t === 'body' ? [] : CYMS[t] || SKINS[t] || TOMS)); types.forEach((t, i) => { if (!out[i]) seek(i, ELSE[+(t === 'body' || !CYMS[t])]); }); return out;
}
const api = { outsOf, sideOf, PLACES, CARRY, AIR_OF, BLEND, SPILL, MIDDLE, GAIN, room, mics, paths, tail, pieces, faders };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RoomModel = api;
})(typeof self !== 'undefined' ? self : this);
