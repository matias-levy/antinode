/* Makes the plugin's window, one self-contained page, out of the files in plugin/window: node tools/window.js [--html out.html]
   It writes plugin/window.inc. The page can also run by itself in a browser. Where it has to be a little different in the plugin, the exact words are replaced here, and this stops if they are no longer there. */
const fs = require('fs'), path = require('path'), here = path.join(__dirname, '..') + '/', D = here + 'plugin/window/page/', read = f => fs.readFileSync(D + f, 'utf8'), own = f => fs.readFileSync(here + 'plugin/window/' + f, 'utf8');
const swap = (file, text, pairs) => { for (const [a, b] of pairs) { const n = text.split(a).length - 1; if (n !== 1) throw new Error(`${file}: found ${n} times, not once: ${a.slice(0, 80)}`); text = text.replace(a, () => b); } return text; };
const store = s => s.replace(/\blocalStorage\b/g, 'antinode.store');
const engine = store(swap('engine.js', read('engine.js'), [
  ['const send = m => { if (!port) return queue.push(m); rouse(); port(m); };', 'const send = () => {};      // the plugin makes the sound'],
  ['...(w.kind === \'drum\' && S.ring > 0 && stirOthers(w, hit.parts)), ', ''],
  ['const api = { M, C, O, RM,', 'const api = { newId: () => uid++, sawId: n => { if (n >= uid) uid = n + 1; }, reseat: () => { seated.clear(); placeKit(); }, M, C, O, RM,']]));
const library = store(read('library.js'));
const win = store(swap('window.js', read('window.js'), [
  ['const save = () => { clearTimeout(saving); saving = setTimeout(keep, 400); }, keepNow = () => { if (saving) keep(); };', 'const save = () => { if (!saving) saving = setTimeout(keep, 12); }; let keepNow = () => { if (saving) keep(); };'],
  ["addEventListener('pagehide', keepNow);", "addEventListener('pagehide', () => keepNow());"],
  ['stack = W < 620 && innerHeight > W;', 'stack = false;'],
  ['const z = Math.max(.35, Math.min(view.zoom, (W - 44) / (view.fold ? HALF : FULL), Math.max(300, innerHeight - 32) / TALL));', 'const z = view.zoom;'],
  ['if (from) set((e.clientX - from.off - from.cx) * 2 / from.w);', 'if (from) set((e.clientX - from.off) / from.w);'],
  ['if (old[i]?.t === type(w)) w.vis = old[i].vis;', 'if (old[i]?.t === type(w)) w.vis = old[i].vis; w.id = back.rows[i].id;'],
  ['This browser does not let the page keep anything, and your Claude account could not be reached.', 'The folder for your kits could not be written to.'],
  ['window.__window = { E, view, strike, drawKit, visOf };', () => own('after.js') + 'window.__window = { E, view, strike, drawKit, visOf };']].map(([a, b]) => [a, typeof b === 'function' ? b() : b])));
const font = path.join(here, 'plugin/window/HostGrotesk.woff2'), face = `@font-face{font-family:'Host Grotesk';font-weight:300 800;src:url(data:font/woff2;base64,${fs.readFileSync(font).toString('base64')}) format('woff2')}`;
let html = read('index.html'); html = html.replace(/<meta name="claude[^>]*>\s*/g, '').replace(/<link rel="preconnect"[^>]*>\s*/g, '').replace(/<link id="font"[^>]*>\s*/, '<style id="font"></style>\n').replace('<link rel="stylesheet" href="window.css">', () => `<style>${face}\n${read('window.css')}\n${own('plugin.css')}</style>`);
const js = { 'drum-model.js': read('drum-model.js'), 'cymbal-model.js': read('cymbal-model.js'), 'object-model.js': read('object-model.js'), 'room-model.js': read('room-model.js'), 'beats.js': read('beats.js'), 'kits.js': read('kits.js'), 'engine.js': engine, 'library.js': library, 'dots.js': read('dots.js'), 'window.js': win };
let first = true; html = html.replace(/<script src="([\w-]+\.js)"><\/script>\s*/g, (_, f) => { if (!(f in js)) throw new Error('not expected: ' + f); const lead = first ? `<script>\n${own('before.js')}</script>\n` : ''; first = false; if (/<\/script/i.test(js[f])) throw new Error(f + ' would end its script early'); return lead + (js[f] ? `<script>\n${js[f]}\n</script>\n` : ''); });
if (/<script src|https?:\/\/(?!www\.w3\.org)/.test(html.replace(/\/\*[\s\S]*?\*\//g, ''))) throw new Error('the window must not need anything from outside');
/* A Mac shows the window with the web view it came with, so an old Mac has an old one. These are too new for macOS 11, and one of them in a script stops all of it. */
for (const [what, too] of [['script', /(\?\?|\|\||&&)=/], ['style', /[;{\s](inset|translate|rotate|scale)\s*:|:is\(|:where\(/]]) for (const [, text] of html.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(new RegExp(`<${what}[^>]*>([\\s\\S]*?)</${what}>`, 'g'))) { const m = text.match(too); if (m) throw new Error(`too new for an old Mac: ${text.slice(Math.max(0, m.index - 40), m.index + 40)}`); }
const [a, b, ...more] = html.split('boot = BOOT,'); if (b === undefined || more.length) throw new Error('no single place for BOOT'); const D_ = 'AN~'; if (html.includes(')' + D_)) throw new Error('delimiter');
const parts = [...cut(a + 'boot = '), null, ...cut(',' + b)]; function cut(s) { const out = []; for (let i = 0; i < s.length;) { let n = Math.min(s.length, i + 12000); while (n < s.length && s.charCodeAt(n) >= 0xdc00 && s.charCodeAt(n) < 0xe000) n--; out.push(s.slice(i, n)); i = n; } return out; }
fs.writeFileSync(here + 'plugin/window.inc', '/* Made by tools/window.js out of plugin/window. Do not edit. */\n' + parts.map(p => p === null ? '"BOOT",' : `R"${D_}(${p})${D_}",`).join('\n') + '\n');
const at = process.argv.indexOf('--html'); if (at > 0) fs.writeFileSync(process.argv[at + 1], html); console.log(`window: ${(html.length / 1024).toFixed(0)} KB`);
