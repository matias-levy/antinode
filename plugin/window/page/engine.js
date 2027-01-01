/* The kit and its sound, with nothing about how it looks. Everything between the two "same as the page" marks does what the
   browser version does, with less work, so both make the same sound. */
window.Engine = (() => {
'use strict';
const M = window.DrumModel, C = window.CymbalModel, RM = window.RoomModel, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), TAU = Math.PI * 2;
const TYPES = { drum: M.DRUMS, cymbal: C.CYMBALS }, KINDS = ['drum', 'cymbal'], MOST = 12;
const copy = v => JSON.parse(JSON.stringify(v)), ones = n => Array(n).fill(1);
const num = (v, a, b, d) => typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d;

/* ---------- The kit ----------
   Q.rows is the whole kit. Each row is one drum or cymbal: its sound, where it was last hit, how loud it is, the MIDI note that plays it,
   and `from`, the settings it started with, which Reset and a double click go back to. S holds what the whole kit shares. */
const stock = (kind, t) => kind === 'drum'
  ? { drum: t, size: M.DRUMS[t].d * 100, depth: M.DRUMS[t].depth * 100, tight: 1, muffle: 0, snares: M.DRUMS[t].snares, glide: 1, levels: ones(M.MODE_KEYS.length), force: .75, decay: 1, release: 6 }
  : { cymbal: t, size: C.CYMBALS[t].d * 100, thick: 1, bell: 1, open: 0, rivets: 0, tape: 0, bloom: 1, bands: ones(C.OCTAVES), force: .75, decay: 1, release: 20 };
const FIELDS = { drum: Object.keys(stock('drum', 'tom')), cymbal: Object.keys(stock('cymbal', 'crash')) };
const HOUSE = () => ({ space: .4, walls: .5, ceiling: .5, close: 1, over: 1, away: 1, overAt: [.6, .35], roomAt: [1.1, 3] });
/* The room a kit comes in: the usual one, except where the kit says otherwise. Volume and spill belong to the player, so the built-in kits leave them alone. */
const home = () => ({ ...HOUSE(), room: .18, ...copy(Q.own ? Q.own.room : BEATS[Q.kit]?.room || {}) });
const S = { ...HOUSE(), room: .18, ring: 0, volume: .8, apart: false };      // apart: every piece on an output of its own. Like the volume it belongs to the song, not to the kit
const outs = () => RM.outsOf(Q.rows.map(w => typeOf(w)));
const build = (kind, sound) => kind === 'drum' ? M.buildDrum(sound) : C.buildCymbal(sound);
const typeOf = w => w.sound[w.kind];
/* The usual drum map, where note 36 is the bass drum. The first free note in a type's list is used, then anything free from 60 up. */
const MAP = { kick: [36, 35], snare: [38, 40, 37], tom: [48, 50, 47, 45], floor: [43, 41], conga: [63, 64, 62], frame: [60, 61], timp: [45, 47, 41, 43], crash: [49, 57], ride: [51, 59, 53], splash: [55], china: [52], hat: [42, 44, 46] };
const ranged = w => w.low >= 0 && w.high >= w.low;
const owns = (w, n) => ranged(w) ? n >= w.low && n <= w.high : n === w.note;
function freeNote(w, rows) {
  const used = new Set(); for (const v of rows) if (v !== w) { if (ranged(v)) { for (let n = v.low; n <= v.high; n++) used.add(n); } else used.add(v.note); }
  const first = typeOf(w) !== 'hat' ? MAP[typeOf(w)] || [] : w.sound.open < .15 ? [42, 44, 46] : w.sound.open < .6 ? [44, 46, 42] : [46, 44, 42];
  for (const n of first) if (!used.has(n)) return n; for (let n = 60; n < 108; n++) if (!used.has(n)) return n; return 60;
}
let uid = 1;
function newRow(kind, t, extra = {}) {
  const w = { id: uid++, kind, sound: { ...stock(kind, t), ...copy(extra.sound || {}) }, spot: { ...(extra.spot || { r: TYPES[kind][t].hit, a: .7 }) }, level: extra.level ?? (kind === 'drum' ? .9 : .55), mute: !!extra.mute, note: extra.note, low: extra.low, high: extra.high, poly: !!extra.poly, seat: extra.seat };      // seat: which pad of the window it sits on, once it has been given one. low/high: a range of notes, the base being note
  w.from = extra.from ? copy(extra.from) : { sound: copy(w.sound), level: w.level }; w.model = build(kind, w.sound); return w;
}
const MACROS = 8, LFOS = 2, ADSRS = 2, emptyMacro = i => ({ name: 'Macro ' + (i + 1), value: 0 });
const emptyLfo = () => ({ sync: false, retrig: false, rate: 1, shape: 'sine', morph: 0 }), emptyAdsr = () => ({ a: .001, d: .12, s: .7, r: .25 });
const Q = { kit: 'rock', own: null, edited: false, sel: 0, rows: [], macros: Array.from({ length: MACROS }, (_, i) => emptyMacro(i)), maps: [], lfos: [emptyLfo(), emptyLfo()], adsrs: [] };      // own: the player's saved kit on the pads, as { id, name, room, spill }, or null for one of the built-in ones. macros, maps and sources belong to the song, not the kit
const adsrsNow = () => Q.rows.map(w => { const had = Q.adsrs.find(o => o.ch === w.id); return had ? { ch: w.id, env: [0, 1].map(i => ({ ...emptyAdsr(), ...(had.env?.[i] || {}) })) } : { ch: w.id, env: [emptyAdsr(), emptyAdsr()] }; });
const row = () => Q.rows[Q.sel];
const channel = w => w.id + ':' + w.sound[w.kind];               // the name the engine knows this row's drum or cymbal by
const tuning = s => JSON.stringify(FIELDS.drum.filter(k => k !== 'force').map(k => s[k]));
let house = RM.room({ size: S.space, walls: S.walls, ceiling: S.ceiling }), spots = RM.mics(house, S.overAt, S.roomAt);
const drawMics = () => {}, wakeFrame = () => api.onsound?.();

/* ===== same as the page, from here ===== */
let ctx, port, bus, out, pour, echo, nextId = 1, heard = {};                  // heard: how strongly everything is ringing right now, cymbals band by band
const queue = [];
const send = m => { if (!port) return queue.push(m); rouse(); port(m); };
async function openSound() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) throw new Error('no audio');
  if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch {}
  ctx = new AC({ latencyHint: ROOM_TO_SPARE[spare] });
  // Some computers are set to 96 or 192 thousand samples a second. That is two or four times the work, all of it above what anyone can hear, so there it runs at an even half or quarter and the browser fills in.
  const times = Math.floor(ctx.sampleRate / 44100); if (times > 1) try { const slower = new AC({ latencyHint: ROOM_TO_SPARE[spare], sampleRate: ctx.sampleRate / times }); ctx.close().catch(() => {}); ctx = slower; } catch {}
  bus = ctx.createGain();
  // With every fader up in a hard room the echoes can pile past full scale. This leaves everything below 0.92 alone and rounds off the rest.
  const cap = out = ctx.createWaveShaper(), top = 12, half = ctx.createGain(); half.gain.value = 1 / top; const bend = new Float32Array(24001); for (let i = 0; i < 24001; i++) { const x = (i / 12000 - 1) * top, a = Math.abs(x); bend[i] = a < .92 ? x : Math.sign(x) * (a > 2.5 ? .99 : .92 + .07 * Math.tanh((a - .92) / .07)); } cap.curve = bend;
  bus.connect(half).connect(cap).connect(ctx.destination);
  setLevels();
  /* The fast synthesizer if this browser can run it, or else the plain one. They sound the same. The fast one makes the room's echo too. */
  const fast = Uint8Array.from(atob(fastBank.code), c => c.charCodeAt(0)); try { if (!WebAssembly.validate(fast)) basic = true; } catch { basic = true; }
  const code = `const sineBank=${sineBank.toString()};const fastBank=${fastBank.toString()};registerProcessor('sine-bank',class extends AudioWorkletProcessor{constructor(o){super();try{this.b=fastBank(sampleRate,o.processorOptions.fast)}catch{this.b=sineBank(sampleRate);this.port.postMessage('plain')}this.port.onmessage=e=>this.b.message(e.data);this.n=0;this.far=o.processorOptions.far}process(i,o){const c=o[0],w=Date.now()/1000-currentTime;if(this.n%350===0){if(this.hi-this.lo>this.far)this.port.postMessage('late');this.lo=this.hi=w}else if(w<this.lo)this.lo=w;else if(w>this.hi)this.hi=w;this.b.render(c[0],c[1],currentTime,c[2]);if(++this.n%14===0){const l=this.b.levels();if(l||this.l)this.port.postMessage(l);this.l=l}return true}})`;
  const urls = [() => URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), () => 'data:text/javascript;charset=utf-8,' + encodeURIComponent(code)];
  let ok = false;
  if (ctx.audioWorklet) for (const u of urls) { try { await ctx.audioWorklet.addModule(u()); ok = true; break; } catch {} }
  if (ok) {
    const node = new AudioWorkletNode(ctx, 'sine-bank', { numberOfInputs: 0, outputChannelCount: [basic ? 3 : 2], processorOptions: { fast, far: Math.max(.03, 2 * (ctx.baseLatency || 0) + .01) } });      // far: how late, in seconds, is late enough to hear
    wire(node); port = m => node.port.postMessage(m, m.type === 'echo' ? [m.l.buffer, m.r.buffer] : []);
    node.port.onmessage = e => { if (e.data === 'plain') { if (!basic) { basic = true; reopen(); } return; } if (e.data === 'late') return late(); heard = e.data || {}; if (e.data) wakeFrame(); else doze(); };
  } else {                                                     // same oscillators, run on the page instead
    let bank; try { bank = basic ? sineBank(ctx.sampleRate) : fastBank(ctx.sampleRate, fast); } catch { basic = true; bank = sineBank(ctx.sampleRate); } const node = ctx.createScriptProcessor(512 << spare, 0, basic ? 3 : 2);
    node.onaudioprocess = e => { bank.render(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1), e.playbackTime, basic ? e.outputBuffer.getChannelData(2) : null); const l = bank.levels(), was = heard; heard = l || {}; if (l) wakeFrame(); else if (Object.keys(was).length) doze(); };
    wire(node); port = m => bank.message(m); window.__node = node;
  }
  window.__sound = { mode: ok ? 'worklet' : 'page', plain: basic, ctx, bus, out }; watched = null; opened = performance.now();
  for (const m of queue.splice(0)) port(m); doze();
  setEcho();
}
/* Left and right come out of the engine. From the plain one there is a third channel, what the kit pours into the room, and the browser makes the echo out of that. */
let basic = false;
function wire(node) {
  if (!basic) { source = { node, out: bus, on: true }; node.connect(bus); return; }
  const out = ctx.createChannelSplitter(3), lr = ctx.createChannelMerger(2); node.connect(out); source = { node, out, on: true }; out.connect(lr, 0, 0); out.connect(lr, 1, 1); lr.connect(bus);
  pour = ctx.createGain(); out.connect(pour, 2); if (echo) pour.connect(echo.conv);
}
/* In silence there is nothing to work out. Once everything has rung out, and the longest echo after it, the synthesizer is unplugged. The next message of any kind plugs it back in before it is sent. */
let source = null, dozing = 0;
const rouse = () => { if (source && !source.on) { source.node.connect(source.out); source.on = true; } doze(); }, doze = () => { clearTimeout(dozing); const mine = source; dozing = setTimeout(() => { if (mine === source && mine.on && !Object.keys(heard).length) { mine.node.disconnect(); mine.on = false; } }, 6000); };
/* The room's later echoes, built a few thousandths of a second at a time so the page never stops. A new room fades in over the old one, so moving the walls never clicks.
   The fast synthesizer takes it from there: see The echo in fast-bank.c. The rest of this is for the plain one. */
let building = 0, units = [], faded = 0;
function setEcho() {
  if (!ctx) return; const mine = ++building, key = [house.V, ...house.t60].join(); if (echo && echo.key === key) return;      // a room that sounds the same as the last one keeps its echoes
  const work = RM.pieces(house, ctx.sampleRate);
  const step = () => { if (mine !== building) return; const t0 = performance.now(); let s; do s = work.next(); while (!s.done && performance.now() - t0 < 4); s.done ? hang(...s.value) : setTimeout(step); };
  const hang = (l, r) => { if (mine !== building) return; if (!basic) { echo = { key }; port({ type: 'echo', l, r }); return; } const left = faded - performance.now(); left > 0 ? setTimeout(hang, left, l, r) : hangEcho(l, r, key); };
  setTimeout(step);
}
/* There are only ever two echo units, used in turn: one plays while the other fades out and is then emptied. An echo is by far the biggest thing kept in memory, and a new unit for every room would leave the old ones lying about for minutes. */
function hangEcho(l, r, key) {
  if (!units.length) units = [0, 1].map(() => { const conv = ctx.createConvolver(), gain = ctx.createGain(); conv.normalize = false; conv.connect(gain).connect(bus); return { conv, gain }; });
  const old = echo, b = ctx.createBuffer(2, l.length, ctx.sampleRate), t = ctx.currentTime; echo = units.find(q => q !== old); echo.key = key; b.copyToChannel(l, 0); b.copyToChannel(r, 1); echo.conv.buffer = b;
  const g = echo.gain.gain; g.cancelScheduledValues(t); g.setValueAtTime(old ? 0 : 1, t); if (old) g.linearRampToValueAtTime(1, t + .12); pour?.connect(echo.conv);
  if (old) { faded = performance.now() + 500; old.gain.gain.cancelScheduledValues(t); old.gain.gain.setTargetAtTime(0, t, .05); const from = pour; setTimeout(() => { try { from?.disconnect(old.conv); } catch {} old.conv.buffer = null; }, 480); }
}
let echoTimer = 0;
/* Room turns the overheads, the room mics and every echo up or down together. The scale makes it as loud at each setting as the plain echo it once was. */
const setMics = () => send({ type: 'mics', ...RM.faders({ close: S.close, over: S.over, room: S.away, wet: S.room * 7.6 }) });
function setRoom(rebuilt) {
  if (rebuilt) { house = RM.room({ size: S.space, walls: S.walls, ceiling: S.ceiling }); clearTimeout(echoTimer); echoTimer = setTimeout(setEcho, 90); }
  spots = RM.mics(house, S.overAt, S.roomAt); placeKit(); drawMics();
}
/* Everyone's seat. Rows that play the very same drum, such as a snare and its rim, share one. Two different ones of a kind stand side by side; all the hi-hats are one pair of cymbals. */
const seated = new Map();
function placeKit() {
  const many = {}, same = new Map(), now = [house.w, house.h, house.bounce, ...spots.flat()].join();
  for (const w of Q.rows) {
    const ch = channel(w), t = typeOf(w), drum = w.kind === 'drum', [x, y, z] = RM.PLACES[t], twin = drum ? tuning(w.sound) : t === 'hat' ? t : ch;
    if (!same.has(twin)) { const k = many[t] = (many[t] ?? -1) + 1; const side = x + k * (drum ? .4 : .9) * (x > .5 && !drum ? -1 : 1); same.set(twin, [k ? clamp(side, house.x0 + .15, house.x1 - .15) : x, y, z]); }
    w.at = same.get(twin); const key = now + w.at; if (seated.get(ch) === key) continue; seated.set(ch, key);
    const turn = (1 + RM.sideOf(t, w.at[0], drum)) * Math.PI / 4;
    send({ type: 'place', ch, paths: RM.paths(house, spots, w.at, drum), left: Math.SQRT2 * Math.cos(turn), right: Math.SQRT2 * Math.sin(turn), near: drum ? 1 : RM.SPILL[t], carry: RM.CARRY[t], air: RM.AIR_OF[t] ?? 1, blend: RM.BLEND[t] ?? 0 }); send({ type: 'loud', ch, level: w.level, jump: 1 });
  }
}
/* Drums setting each other ringing. Each different drum in the kit has a hum of its own; rows that play the very same drum share one, and a muted row stays silent.
   Returns what one hit adds to every other drum's hum, for the engine, and which hum belongs to the drum being hit. */
const setRing = () => send({ type: 'ring', amount: S.ring }), listeners = new WeakMap();
function stirOthers(w, parts) {
  const kit = new Map(), me = tuning(w.sound); for (const v of Q.rows) if (v.kind === 'drum') { const k = tuning(v.sound), had = kit.get(k); if (!had || (had.mute && !v.mute)) kit.set(k, v); }
  const stir = [], how = Math.min(1, w.level / .9); let twin;
  for (const [k, v] of kit) {
    const ch = channel(v); if (k === me) { twin = ch; continue; } if (v.mute || !(v.level > 0)) continue;
    let q = listeners.get(v.model); if (!q) listeners.set(v.model, q = M.answerer(v.model));
    const quick = Math.max(0, 6.91 / v.sound.release - 6.91 / 6), list = q.map(y => ({ ...y, alpha: y.alpha / v.sound.decay + quick })), sign = v.sound.decay + '|' + v.sound.release;      // a hand-muted drum hums only briefly
    if (v.hums !== v.model || v.humSign !== sign) { const get = fn => Float64Array.from(list, fn); send({ type: 'hum', ch, f: get(y => y.f), a: get(y => y.alpha), L: get(y => y.L), R: get(y => y.R), up: get(y => y.up), round: get(y => y.round) }); v.hums = v.model; v.humSign = sign; }
    stir.push([ch, M.answers(w.model, parts, list, M.gapOf(typeOf(w), typeOf(v))).map(x => x * how)]);
  }
  return { stir, twin };
}
const drop = ch => { for (const w of Q.rows) if (channel(w) === ch) w.hums = null; seated.delete(ch); send({ type: 'drop', ch }); };
function setLevels() { if (ctx) bus.gain.setTargetAtTime(S.volume * S.volume * 1.5, ctx.currentTime, .01); }
const wake = () => { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); };

/* Send one hit of any row to the sine bank, now or at a time on the audio clock. Returns what the pictures need. */
function sound(w, id, r, a, force, o = {}) {
  const s = w.sound, at = o.at || 0, gate = o.gate || 0, ch = channel(w);
  if (w.kind === 'drum') {
    if (!seated.has(ch)) placeKit(); const hit = M.strike(w.model, { r, angle: a, force });
    const root = Math.sqrt(s.decay); for (const q of hit.parts) q.alpha /= q.kind <= 1 ? s.decay : root;
    send({ type: 'loud', ch, level: w.level, jump: 1 }); send({ ...(S.ring > 0 && stirOthers(w, hit.parts)), type: 'hit', ch, drum: ch, id, at, gate, parts: M.pack(hit.parts, 1), release: s.release, glide: hit.glide, hold: hit.hold, main: w.model.main.f });
    return { id, w, force, hit };
  }
  if (w.sent !== w.model) sendCymbal(w);
  const hit = C.strike(w.model, { r: Math.min(r, 1), angle: a, force });
  // All the hi-hats in the kit are one pair of cymbals, so a closed stroke stops an open one.
  if (s.cymbal === 'hat') for (const v of Q.rows) if (v !== w && v.sound.cymbal === 'hat' && v.sent) send({ type: 'damp', ch: channel(v), at, rate: 45 * Math.pow(1 - s.open, 3) });
  send({ type: 'loud', ch, level: w.level }); send({ type: 'strike', ch, id, at, gate, amp: hit.amp, E: hit.E, keep: hit.keep, level: w.level });
  send({ type: 'tap', ch, at, parts: M.packTap(hit.tap, w.level) });
  return { id, w, force, hit };
}
function sendCymbal(w) { send(C.message(w.model, channel(w), w.level, w.sound.release)); w.sent = w.model; placeKit(); }
/* ===== to here ===== */

/* ---------- Slow computers ----------
   A computer that is late with the sound leaves gaps, heard as crackle. It may be too slow all the time, so the audio clock falls behind the real one, or be held up now and then
   by other things, which only the sound's own thread can see. After three late moments close together, the sound is opened again with more made ahead of time. Hits then sound a
   little later (up to a tenth of a second), but clean. That is remembered for the next visit, and after a day a little less is tried again. */
const ROOM_TO_SPARE = ['interactive', .045, .1], SPARE = 'antinode-spare'; let spare = 0, watched = null, lates = [], opened = 0;
try { const [n, when] = (localStorage.getItem(SPARE) || '0,0').split(','); spare = clamp((+n || 0) - (Date.now() - when > 864e5), 0, 2); } catch {}
function late() {
  const now = performance.now(); if (document.hidden || now < opened + 3000 || spare > 1) return; lates = lates.filter(t => now - t < 12000); lates.push(now); if (lates.length < 3) return;
  lates = []; spare++; try { localStorage.setItem(SPARE, spare + ',' + Date.now()); } catch {} reopen();
}
function keepUp() {
  if (!ctx || ctx.state !== 'running' || document.hidden) { watched = null; return; } const now = performance.now() / 1000, at = ctx.currentTime;
  if (watched) { const behind = now - watched.now - (at - watched.at); if (behind > .04 && behind < 2) late(); } watched = { now, at };
}
function reopen() {
  const old = ctx; port = pour = echo = source = null; units = []; faded = 0; heard = {}; queue.length = 0; seated.clear(); for (const w of Q.rows) w.sent = w.hums = null; try { old.close(); } catch {}
  setMics(); setRing(); placeKit(); openSound().then(() => { wake(); warm(); }).catch(() => {});
}
/* Nothing is heard on a page nobody is looking at once it has rung out, so it can rest. */
const rest = () => { if (!ctx || !document.hidden) return; if (Object.keys(heard).length) setTimeout(rest, 2000); else setTimeout(() => { if (document.hidden && !Object.keys(heard).length) ctx.suspend().catch(() => {}); }, 5000); };
document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); else if (navigator.userActivation?.hasBeenActive ?? true) wake(); });
/* The first hit on a piece has the most to work out. It is done ahead, one piece at a time, while nothing else is going on. */
let warming = 0;
function warm() {
  clearTimeout(warming); const left = [...Q.rows], next = () => {
    const w = left.shift(); if (!w) return; warming = setTimeout(next, 25); if (!Q.rows.includes(w)) return; const at = { r: w.spot.r, angle: w.spot.a, force: w.sound.force };
    if (w.kind === 'drum') M.strike(w.model, at); else { C.strike(w.model, { ...at, r: Math.min(at.r, 1) }); if (w.sent !== w.model) sendCymbal(w); }
  }; warming = setTimeout(next, 300);
}

const letGo = id => send({ type: 'release', id });
/* Hit a row: r is how far out from the middle, 1 being the edge, and a is the direction. A muted row makes no sound. */
function hit(w, r, a, o = {}) {
  wake(); w.spot = { r, a }; const f = o.force || w.sound.force, force = clamp(f * (.96 + .08 * Math.random()), .02, Math.max(1, f)); if (w.mute) return null;
  const h = sound(w, nextId++, r, a, force); if (!o.hold) setTimeout(() => letGo(h.id), 90); return h;
}
/* How strongly a row is sounding now, 0 to 1. */
const ringing = w => { const l = heard[channel(w)]; return !l ? 0 : w.kind === 'drum' ? clamp((20 * Math.log10(l[0] / (w.level || 1) + 1e-6) + 64) / 58, 0, 1) : clamp((10 * Math.log10(l.reduce((s, v) => s + v * v, 0) + 1e-12) + 62) / 50, 0, 1); };

/* ---------- Changing things ---------- */
function rebuild(w, resized) {
  w.model = build(w.kind, w.sound);
  if (w.kind === 'drum') { send({ type: 'tune', drum: channel(w), main: w.model.main.f }); placeKit(); }
  else if (resized) send({ type: 'tune', ch: channel(w), main: w.model.main });            // glide what is ringing; the new set of sines goes out with the next hit
  else if (w.sent) sendCymbal(w);
}
function hearLevel(w) { send({ type: 'loud', ch: channel(w), level: w.level }); }
function set(w, key, v) { w.sound[key] = v; rebuild(w, key === 'size' || key === 'thick'); }
function setPart(w, i, v) { w.sound[w.kind === 'drum' ? 'levels' : 'bands'][i] = v; rebuild(w); }
function setKit(key, v) { S[key] = v; if (key === 'volume') setLevels(); else if (key === 'ring') setRing(); else if (key === 'space' || key === 'walls' || key === 'ceiling') setRoom(true); else setMics(); }
function moveMic(i, x, y) { const side = i & 1 ? 1 : -1; S[i < 2 ? 'overAt' : 'roomAt'] = [clamp(side * (x - RM.MIDDLE), .1, house.w / 2 - .2), clamp(y, house.y0 + .2, house.y1 - .2)]; setRoom(false); }
function resetRoom() { Object.assign(S, home()); setMics(); setRoom(true); }
function become(w, kind, t) {                                    // turn one piece into any other, on the same pad. A drum that becomes a cymbal, or the other way round, takes a new level too
  drop(channel(w)); const n = newRow(kind, t); if (kind !== w.kind) w.level = n.level; Object.assign(w, { kind, sound: n.sound, spot: n.spot, from: n.from, model: n.model, sent: null }); w.note = freeNote(w, Q.rows); placeKit();
}
function reset(w) { const t = typeOf(w); drop(channel(w)); w.sound = copy(w.from.sound); w.level = w.from.level; w.sent = null; w.spot = { r: TYPES[w.kind][t].hit, a: .7 }; rebuild(w); placeKit(); hearLevel(w); }
const hasRoom = () => Q.rows.length < MOST, reseat = () => { for (const w of Q.rows) w.seat = undefined; };
function add(kind, t) {
  if (!hasRoom()) return; const w = newRow(kind, t), at = kind === 'drum' ? Q.rows.filter(v => v.kind === 'drum').length : Q.rows.length;
  w.note = freeNote(w, Q.rows); Q.rows.splice(at, 0, w); Q.sel = at; reseat(); placeKit();
}
function remove(w) { if (Q.rows.length < 2) return; const i = Q.rows.indexOf(w); drop(channel(w)); Q.rows.splice(i, 1); Q.sel = Math.min(i, Q.rows.length - 1); reseat(); placeKit(); }

/* ---------- Whole kits and saving ---------- */
const kitRows = k => { const rows = BEATS[k].rows.map(b => newRow(b.drum ? 'drum' : 'cymbal', b.drum || b.cymbal, { sound: b.sound, spot: { r: b.r, a: .7 }, level: b.level, note: b.note, seat: b.seat })); for (const w of rows) w.note = w.note ?? freeNote(w, rows); return rows; };
function use(rows, sel) { for (const w of Q.rows) drop(channel(w)); Q.rows = rows; const tom = rows.findIndex(w => typeOf(w) === 'tom'); Q.sel = rows[sel] ? sel : Math.max(0, tom); placeKit(); warm(); }
/* Put a kit on the pads, in its own room. Says whether the room was rebuilt, since new echoes take a moment. */
function settle(rows) { Q.edited = false; const at = home(), moved = Object.keys(at).some(i => String(at[i]) !== String(S[i])), built = ['space', 'walls', 'ceiling'].some(i => at[i] !== S[i]); Object.assign(S, at); use(rows, -1); if (moved) { setMics(); setRoom(built); } return built; }
const loadKit = k => { Q.kit = k; Q.own = null; return settle(kitRows(k)); };
/* The player's own kits, in the form described in library.js. A saved kit is everything it takes to sound the same again, so it brings its spill too. */
const keepRow = ({ kind, sound, spot, level, mute, note, low, high, poly, seat }) => ({ kind, sound, spot, level, mute, note, ...(low >= 0 && high >= low ? { low, high, poly: !!poly } : {}), seat }), roomNow = () => copy(Object.fromEntries(Object.keys(home()).map(k => [k, S[k]])));
const preset = name => copy({ format: 'antinode-kit', version: 1, name, spill: S.ring, room: roomNow(), rows: Q.rows.map(keepRow) });
function loadOwn({ id, name, kit }) { const rows = readRows(kit?.rows); if (!rows.length) return null; Q.own = { id, name, room: readRoom(kit.room, { ...HOUSE(), room: .18 }), spill: S.ring = num(kit.spill, 0, 3, 0) }; setRing(); return settle(rows); }
/* What is on the pads has just been saved: from now on, Reset goes back to this. */
function saved(id, name) { Q.own = { id, name, room: roomNow(), spill: S.ring }; Q.edited = false; for (const w of Q.rows) w.from = { sound: copy(w.sound), level: w.level }; }
const state = () => copy({ ...S, kit: Q.kit, own: Q.own, edited: Q.edited, sel: Q.sel, macros: Q.macros, maps: Q.maps, lfos: Q.lfos, adsrs: adsrsNow(), rows: Q.rows.map(({ kind, sound, spot, level, mute, note, low, high, poly, from, seat }) => ({ kind, sound, spot, level, mute, note, ...(low >= 0 && high >= low ? { low, high, poly: !!poly } : {}), from, seat })) });
/* Take in a saved kit, keeping only what makes sense. */
const fits = (kind, t, o) => { const s = stock(kind, t); for (const k of FIELDS[kind]) { const v = o?.[k]; if (k !== kind && typeof v === typeof s[k] && (typeof v !== 'number' || isFinite(v)) && (!Array.isArray(s[k]) || (Array.isArray(v) && v.length === s[k].length && v.every(x => typeof x === 'number' && isFinite(x))))) s[k] = copy(v); } return s; };
const readRows = list => { const rows = (Array.isArray(list) ? list : []).filter(w => TYPES[w?.kind]?.[w.sound?.[w.kind]]).slice(0, MOST).map(w => { const t = w.sound[w.kind], sound = fits(w.kind, t, w.sound), level = num(w.level, 0, 1.5, .9);
    const note = num(w.note, 0, 127, undefined); let low = num(w.low, 0, 127, -1), high = num(w.high, 0, 127, -1); if (low < 0 || high < 0) low = high = -1; else if (low > high) [low, high] = [high, low];
    return newRow(w.kind, t, { sound, spot: { r: num(w.spot?.r, 0, 1.16, .3), a: num(w.spot?.a, -10, 10, .7) }, level, mute: w.mute, note: low >= 0 ? clamp(note ?? low, low, high) : note, low, high, poly: low >= 0 && !!w.poly, seat: num(w.seat, 0, MOST - 1, undefined), from: { sound: fits(w.kind, t, w.from?.sound || sound), level: num(w.from?.level, 0, 1.5, level) } }); }); for (const w of rows) w.note = w.note ?? freeNote(w, rows); return rows; };
function readRoom(d, or) { const at = { room: num(d?.room, 0, .7, or.room) }; for (const [k, top] of [['space', 1], ['walls', 1], ['ceiling', 1], ['close', 3], ['over', 3], ['away', 3]]) at[k] = num(d?.[k], 0, top, or[k]); for (const k of ['overAt', 'roomAt']) at[k] = [num(d?.[k]?.[0], .1, 8, or[k][0]), num(d?.[k]?.[1], -2, 18, or[k][1])]; return at; }
function restore(d) {
  if (!d || typeof d !== 'object') return false; const rows = readRows(d.rows); if (!rows.length) return false;
  Object.assign(S, readRoom(d, S)); S.ring = num(d.ring, 0, 3, S.ring); S.volume = num(d.volume, 0, 1, S.volume); S.apart = !!d.apart;
  Q.own = typeof d.own?.id === 'string' && typeof d.own.name === 'string' ? { id: d.own.id, name: d.own.name.slice(0, 40), room: readRoom(d.own.room, { ...HOUSE(), room: .18 }), spill: num(d.own.spill, 0, 3, 0) } : null;
  Q.kit = BEATS[d.kit] ? d.kit : 'rock'; Q.edited = !!d.edited; use(rows, num(d.sel, 0, 99, -1) | 0);
  Q.macros = Array.from({ length: MACROS }, (_, i) => { const m = Array.isArray(d.macros) ? d.macros[i] : null, o = emptyMacro(i); if (!m || typeof m !== 'object') return o; o.name = typeof m.name === 'string' && m.name ? m.name.slice(0, 15) : o.name; o.value = num(m.value, 0, 1, 0); return o; });
  const srcOf = (inn, i) => { const kind = typeof inn?.kind === 'string' ? inn.kind : '', id = num(inn?.id, 0, 4096, 0) | 0; if (kind === 'cc' || kind === 'at' || kind === 'bend' || kind === 'vel' || kind === 'poly' || kind === 'lfo' || kind === 'adsr' || kind === 'rand') { const s = { kind, id: kind === 'lfo' ? clamp(id, 0, LFOS - 1) | 0 : kind === 'adsr' ? clamp(id, 0, ADSRS - 1) | 0 : kind === 'rand' ? 0 : id }; if (inn.body) s.body = inn.body; return s; } return { kind: 'macro', id: kind === 'macro' ? clamp(id, 0, MACROS - 1) | 0 : i }; };
  const curveAmt = c => Array.isArray(c) && c.length >= 2 ? clamp(num(c[c.length - 1]?.[1], -1, 1, 1) - num(c[0]?.[1], -1, 1, 0), -1, 1) : 1;
  Q.maps = Array.isArray(d.maps) ? d.maps.slice(0, 128).map(x => ({ src: srcOf(x?.src || x?.in, 0), knob: num(x?.knob, -1, 4200, -1) | 0, amount: num(x?.amount, -1, 1, 1) })).filter(x => x.knob >= 0) : (Array.isArray(d.macros) ? d.macros : []).flatMap((m, i) => (Array.isArray(m?.outs) ? m.outs : []).map(x => ({ src: srcOf(m.in, i), knob: num(x?.knob, -1, 4200, -1) | 0, amount: typeof x?.amount === 'number' ? num(x.amount, -1, 1, 1) : curveAmt(x?.curve) }))).filter(x => x.knob >= 0).slice(0, 128);
  Q.lfos = [0, 1].map(i => { const o = Array.isArray(d.lfos) ? d.lfos[i] : null, z = emptyLfo(); if (!o || typeof o !== 'object') return z; z.sync = !!o.sync; z.retrig = !!o.retrig; z.morph = num(o.morph, -1, 1, 0); z.shape = ['sine', 'triangle', 'saw', 'down', 'square', 'random', 'glider'].includes(o.shape) ? o.shape : 'sine'; z.rate = z.sync ? num(o.rate, 0, 7, 2) : num(o.rate, .05, 20, 1); return z; });
  Q.adsrs = Array.isArray(d.adsrs) ? d.adsrs.map(o => ({ ch: num(o?.ch, 0, 1e15, 0), env: [0, 1].map(i => { const e = o?.env?.[i] || {}, z = emptyAdsr(); z.a = num(e.a, .001, 8, z.a); z.d = num(e.d, .001, 8, z.d); z.s = num(e.s, 0, 1, z.s); z.r = num(e.r, .001, 8, z.r); return z; }) })).filter(o => o.ch) : [];
  setMics(); setRing(); setLevels(); setRoom(true); return true;
}
const start = () => { setMics(); setRing(); setInterval(keepUp, 3000); return openSound(); };

const api = { M, C, RM, home, outs, S, Q, TYPES, KINDS, MOST, MACROS, LFOS, ADSRS, row, typeOf, ranged, owns, hit, letGo, ringing, set, setPart, setKit, moveMic, resetRoom, become, reset, add, remove, hasRoom, loadKit, loadOwn, preset, saved, state, restore, start, wake, channel, adsrsNow, hearLevel, onsound: null, get house() { return house; }, get spots() { return spots; } };
return api;
})();
