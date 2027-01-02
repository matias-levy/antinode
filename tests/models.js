/* What the window's models say, written down as plain numbers for tests/models.cpp to check the sound's against: the window draws with these, and the sound is made with the others.
   node tests/models.js > models.txt */
const D = require('path').join(__dirname, '../plugin/window/page') + '/', M = require(D + 'drum-model.js'), C = require(D + 'cymbal-model.js'), O = require(D + 'object-model.js'), R = require(D + 'room-model.js'), { BEATS } = (() => { const vm = require('vm'), fs = require('fs'), box = {}; vm.createContext(box); vm.runInContext(fs.readFileSync(D + 'beats.js', 'utf8') + ';' + fs.readFileSync(D + 'kits.js', 'utf8') + ';this.BEATS=BEATS', box); return box; })();
const out = [], say = (tag, ...l) => out.push(tag + ' ' + l.flat(9).map(v => typeof v === 'boolean' ? +v : v).join(' ')), ones = n => Array(n).fill(1), drums = Object.keys(M.DRUMS), cyms = Object.keys(C.CYMBALS);
say('zeros', M.ZEROS.length, M.ZEROS.map(z => [z.m, z.n, z.j, z.slope, z.axis, z.split, z.sign]));
let k = 0; const drumCase = (drum, s, hits) => {
  const p = { drum, size: M.DRUMS[drum].d * 100, depth: M.DRUMS[drum].depth * 100, tight: 1, muffle: 0, snares: M.DRUMS[drum].snares, glide: 1, levels: ones(12), force: .75, decay: 1, release: 6, ...s }, d = M.buildDrum(p);
  say('drum', drums.indexOf(drum), p.size, p.depth, p.tight, p.muffle, p.snares, p.glide, p.levels); say('modes', d.modes.length, d.ref, d.top, d.main.f, d.modes.map(q => [q.f, q.alpha, q.u1, q.hum, q.near, q.up, q.round]));
  for (const [r, a, f] of hits) { const seed = 1000 + k++ * 977, h = M.strike(d, { r, angle: a, force: f, seed }), l = M.answerer(d), to = M.buildDrum({ ...p, drum: 'tom', size: 33, depth: 25, snares: 0 }), tl = M.answerer(to); say('hit', r, a, f, seed); say('parts', h.parts.length, h.glide, h.hold, [...M.pack(h.parts, .9)]); say('answer', tl.length, [...M.answers(d, h.parts, tl, M.gapOf(drum, 'tom'))]); }
};
const cymCase = (cymbal, s, hits) => {
  const p = { cymbal, size: C.CYMBALS[cymbal].d * 100, thick: 1, bell: 1, open: 0, rivets: 0, tape: 0, bloom: 1, bands: ones(7), force: .75, decay: 1, release: 20, ...s }, c = C.buildCymbal(p);
  say('cymbal', cyms.indexOf(cymbal), p.size, p.thick, p.bell, p.open, p.rivets, p.tape, p.bloom, p.bands, p.decay); say('plate', c.n, c.k, c.pow, c.skip, c.rattle, c.main, c.ring, c.wash.lo, c.wash.hi, [...c.up], c.wash.D, [...c.wash.w], [...c.wash.a], [...c.f], [...c.a], [...c.gl], [...c.gr], [...c.band]);
  for (const [r, a, f] of hits) { const seed = 1000 + k++ * 977, h = C.strike(c, { r, angle: a, force: f, seed }); say('strike', r, a, f, seed); say('swing', h.keep, [...h.E], [...h.amp], h.tap.map(t => [t.f, t.alpha, t.L, t.R])); }
};
const H = [[0, 0, .75], [.3, .7, .4], [.8, 2, 1], [1.06, 1, 1.7]];
for (const d of drums) { drumCase(d, {}, H); drumCase(d, { size: 25, depth: 33, tight: 1.4, muffle: .45, snares: .3, glide: 1.8, levels: [1, .5, 0, 1.4, 1, 1, .2, 1, 1, 1, 2, 1] }, H.slice(1, 3)); }
for (const c of cyms) { cymCase(c, {}, [[.05, 0, .75], [.6, .7, .3], [.97, 2, 1.8]]); cymCase(c, { size: 38, thick: 1.3, bell: 1.6, open: .4, rivets: .5, tape: .3, bloom: 2, bands: [1, .5, 2, 1, 0, 1, 1.5], decay: 2 }, [[.1, 0, .9], [.9, 2, .2]]); cymCase(c, { bell: 0, open: 1 }, [[.12, 1, 1]]); }
const objCase = (s, hits) => {
  const p = { object: 'body', size: 180, ratio: 1.5, rotate: 1, metal: .25, muffle: 0, glide: 1, pitch2: 270, ratio2: 1.5, rotate2: 1, mix2: 0, comb: 0, feedback: .55, diffuse: 0, spread: .4, levels: ones(12), force: .75, decay: 1, release: 6, ...s }, b = O.buildObject(p);
  say('object', p.size, p.ratio, p.rotate, p.metal, p.muffle, p.glide, p.pitch2, p.ratio2, p.rotate2, p.mix2, p.comb, p.feedback, p.diffuse, p.spread, p.levels); say('body', b.modes.length, b.ref, b.top, b.main.f, b.modes.map(q => [q.f, q.alpha, q.lev, q.axis, q.i, q.j, q.group]));
  for (const [r, a, f] of hits) { const seed = 1000 + k++ * 977, h = O.strike(b, { r, angle: a, force: f, seed }); say('bodyhit', r, a, f, seed); say('bodyparts', h.parts.length, h.glide, h.hold, [...O.pack(h.parts, .9)]); }
};
objCase({}, [[.42, .7, .75], [0, 0, .4], [.9, 2, 1.6]]); objCase({ size: 92, ratio: 2, rotate: .7, metal: .8, muffle: .4, glide: 1.6, levels: [1, .5, 0, 1.4, 1, 1, .2, 1, 1, 1, 2, 1] }, [[.2, 1, .9], [.7, 2, .3]]); objCase({ metal: 0 }, [[.42, .7, .75]]); objCase({ size: 240, ratio: 1.18, rotate: .86, metal: 1, muffle: 0, glide: .4 }, [[.2, .4, .8], [.96, 2, 1.5]]); objCase({ mix2: .7, pitch2: 320, ratio2: 1.22, rotate2: .9, comb: .65, feedback: .72, diffuse: .55, spread: .6 }, [[.42, .7, .9], [.95, 1.4, 1.2]]);
/* every piece of every kit, once */
for (const b of Object.values(BEATS)) for (const w of b.rows) w.drum ? drumCase(w.drum, w.sound || {}, [[w.r, .7, .75]]) : cymCase(w.cymbal, w.sound || {}, [[Math.min(1, w.r), .7, .75]]);
for (const [size, walls, ceiling] of [[.4, .5, .5], [.2, .06, .5], [.78, .52, .9], [1, 1, .1], [0, 0, 0]]) {
  const h = R.room({ size, walls, ceiling }), m = R.mics(h, [.6, .35], [1.1, 3]); say('room', size, walls, ceiling); say('house', h.w, h.d, h.h, h.x0, h.y1, h.bounce, h.ring, h.t60, m); for (const [i, t] of drums.entries()) say('paths', 1, i, [...R.paths(h, m, R.PLACES[t], true)]); for (const [i, t] of cyms.entries()) say('paths', 0, i, [...R.paths(h, m, R.PLACES[t], false)]);
  const [l, r] = R.tail(h, 48000), pick = Array.from({ length: 400 }, (_, i) => Math.floor(i * l.length / 400)); say('tail', l.length, l.reduce((s, v) => s + v * v, 0), r.reduce((s, v) => s + v * v, 0), pick.map(i => [l[i], r[i]]));
}
/* which output each piece has: every kit, then a thousand made up by a die */
let die = 7; const roll = n => (die = die * 16807 % 2147483647) % n; for (const l of [...Object.values(BEATS).map(b => b.rows.map(w => w.drum || w.cymbal)), ...Array.from({ length: 1000 }, () => { const few = roll(3) ? [...drums, ...cyms] : [['kick'], ['hat', 'crash'], ['tom', 'floor'], cyms, ['snare', 'hat']][roll(5)]; return Array.from({ length: 1 + roll(12) }, () => few[roll(few.length)]); })]) say('outs', l.length, l.map(t => drums.includes(t) ? [1, drums.indexOf(t)] : [0, cyms.indexOf(t)]), R.outsOf(l));
process.stdout.write(out.join('\n') + '\n');
