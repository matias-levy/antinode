/* Every built-in kit as the first synthesizer played it (tests/reference), written down for tests/kits.cpp to compare the plugin with: node tests/kits.js <rate> <out folder> [spill]
   The sound is taken from the engine itself, before the last volume, with chance made to run the same way in both. */
const fs = require('fs'), vm = require('vm'), D = require('path').join(__dirname, '../plugin/window/page') + '/', rate = +process.argv[2], OUT = process.argv[3] + '/', spill = +(process.argv[4] || 0), secs = 5;
const src = ['drum-model', 'cymbal-model', 'object-model', 'room-model', 'beats', 'kits', 'engine'].map(f => fs.readFileSync(D + f + '.js', 'utf8')).join('\n;\n').replace('const start = () =>', 'const hook = p => { port = p; for (const m of queue.splice(0)) p(m); }; const start = () =>').replace('const api = { M, C,', 'const api = { hook, M, C,'), fast = require('./reference/fast-bank.js');
const fresh = () => { let seed = 1; const math = Object.create(Math); for (const k of Object.getOwnPropertyNames(Math)) math[k] = Math[k]; math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647; const box = { console, Math: math, setTimeout: () => 0, clearTimeout() {}, setInterval() {}, performance, document: { addEventListener() {}, hidden: false }, navigator: {}, localStorage: { getItem: () => null, setItem() {} } }; box.window = box; box.self = box; vm.createContext(box); vm.runInContext(src + ';this.K=KITS', box); return box; };
const ids = fresh().K.flatMap(k => k[1]); ids.forEach((id, at) => {
  const box = fresh(), E = box.Engine, bank = fast(rate); E.loadKit(id); E.setKit('ring', spill); E.start().catch(() => {}); E.hook(m => bank.message(m)); const [l, r] = box.RoomModel.tail(E.house, rate); bank.message({ type: 'echo', l, r });
  const n = Math.floor(secs * rate / 64), out = new Float32Array(n * 128), L = new Float32Array(64), R = new Float32Array(64), rows = E.Q.rows, lines = [], gone = []; let e = 0; const many = rows.length * 3;
  for (let b = 0; b < n; b++) {
    while (e < many && b >= Math.floor((.1 + e * 3 / many) * rate / 64)) { const i = e % rows.length, w = rows[i], f = [.4, .9, 1.9][Math.floor(e / rows.length)], rr = e % 2 ? .5 : w.spot.r, h = E.hit(w, rr, w.spot.a, { force: f, hold: true }); w.spot.r = rr; lines.push([b, i, rr, w.spot.a, f].join(' ')); if (h) gone.push([b + Math.floor(.09 * rate / 64), h.id]); e++; }
    while (gone.length && gone[0][0] <= b) E.letGo(gone.shift()[1]); bank.render(L, R, b * 64 / rate); for (let k = 0; k < 64; k++) { out[(b * 64 + k) * 2] = L[k]; out[(b * 64 + k) * 2 + 1] = R[k]; }
  }
  fs.writeFileSync(OUT + at + '.raw', Buffer.from(out.buffer)); fs.writeFileSync(OUT + at + '.txt', [id, rate, spill, n, lines.length, ...lines].join('\n') + '\n');
});
