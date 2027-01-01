/* Runs before anything else in the window. By itself in a browser the page would make its own sound and keep kits in the browser. In the plugin both are done by the plugin, through what is here.
   Nothing in the page's own files has to know: tools/window.js puts this in front of them. */
window.antinode = (() => {
'use strict';
const boot = BOOT, page = window.webkit?.messageHandlers?.antinode || window.chrome?.webview || window.__plugin, post = o => { try { page.postMessage(JSON.stringify(o)); } catch {} };
/* A window made large on a big screen is no larger than fits on this one, or the corner that makes it smaller could not be reached. 100 is for the host's own bars. */
{ const v = boot.state.view, w = screen.availWidth, h = screen.availHeight; if (v && v.zoom > 1 && w > 300 && h > 300) v.zoom = Math.max(1, Math.min(v.zoom, (h - 100) / 568, (w - 20) / (v.fold ? 580 : 964))); }
let kits = boot.kits.map(k => ({ ...k, sent: true })), seen = null; const waiting = new Map(), WINDOW = 'nodal-drum-window', KITS_ = 'nodal-drum-kits';
const antinode = {
  boot, post, state: null, onnews: () => {},      // state: called when the window has something to save
  /* What stands in for the browser's own storage. */
  store: {
    getItem: k => k === WINDOW ? JSON.stringify(boot.state) : k === KITS_ ? JSON.stringify({ kits, gone: [] }) : null,
    setItem: (k, v) => { if (k === WINDOW) antinode.state?.(); else if (k === KITS_) throw 0; }      // kits are kept by the plugin, or not at all: library.js then says so
  },
  told(m) {
    if (m.saved) for (const [id, ok] of m.saved) { const w = waiting.get(id); waiting.delete(id); w?.(ok); }
    if (m.kits) { boot.late = false; kits = m.kits.map(k => ({ ...k, sent: true })); seen?.(snapshot()); } antinode.onnews(m);
  }
};
/* library.js knows how to keep kits in a database that others can change too. The plugin's folder of kits is made to look like one. */
const snapshot = () => ({ metadata: { fromCache: false }, docs: kits.map(k => ({ id: k.id, data: () => k })) });
const shelf = {
  onSnapshot(f) { seen = f; f(snapshot()); },
  doc: id => ({
    set: r => new Promise((yes, no) => { waiting.set(id, ok => { if (!ok) return no(); kits = [...kits.filter(k => k.id !== id), { ...r, id, sent: true }]; yes(); }); post({ t: 'keep', kit: { ...r, id } }); setTimeout(() => { if (waiting.delete(id)) no(); }, 4000); }),
    delete: async () => { kits = kits.filter(k => k.id !== id); post({ t: 'drop', id }); }
  })
};
window.claude = { use: async name => name === 'db' ? { collection: () => shelf } : { id: async () => 'me' } };
/* The keyboard belongs to the host, except while a name is being typed. The Tab key, the arrows and the like still work for those who use the window without a mouse. */
const typing = e => e.target?.id === 'kitname'; for (const ev of ['keydown', 'keyup']) addEventListener(ev, e => { if (!typing(e) && (e.key.length === 1 || e.metaKey || e.ctrlKey)) { if (ev === 'keydown') stray(e); e.stopImmediatePropagation(); } }, true);
/* On Windows the whole page can lose the keyboard for a moment, as when the plugin itself moves it here. The name still has its place in the page then, and typing is not over. */
let named = false; const naming = on => { if (on !== named) post({ t: 'type', on: named = on }); }; addEventListener('focusin', e => { if (typing(e)) naming(true); }); addEventListener('focusout', e => { if (typing(e) && !(window.chrome?.webview && document.activeElement === e.target)) naming(false); });
addEventListener('contextmenu', e => { if (!typing(e) && !e.target.closest?.('#note,#range')) e.preventDefault(); }); addEventListener('dragstart', e => e.preventDefault());
/* On Windows a click gives this window the keyboard. It is handed back as soon as the click is over, unless a list is open or a name is being typed. */
let stray = () => {}; if (window.chrome?.webview) {
  const rest = () => setTimeout(() => { const a = document.activeElement; if (a?.id !== 'kitname' && a?.tagName !== 'SELECT') window.chrome.webview.postMessage('rest'); }), leave = list => { list.blur(); rest(); }, isList = e => e.target?.tagName === 'SELECT';
  addEventListener('pointerup', rest, true); addEventListener('change', e => { if (isList(e)) leave(e.target); });
  /* A list that is closed again with nothing new chosen says nothing, so while one that was clicked has the keyboard it is looked at now and then. An open list keeps its keys to itself: a letter that gets here was meant for the host, and would otherwise choose something. Web views before version 133 cannot say whether a list is open, and there only that first letter gives the keyboard back. */
  let clicked = false, looking = 0; const tells = CSS.supports('selector(:open)'); addEventListener('pointerdown', () => { clicked = true; }, true); addEventListener('keydown', e => { if (e.key === 'Tab') clicked = false; }, true);
  addEventListener('focusin', e => { clearInterval(looking); const list = e.target; if (tells && clicked && isList(e)) looking = setInterval(() => { const here = document.activeElement === list; if (here && list.matches(':open')) return; clearInterval(looking); if (here) leave(list); }, 100); });
  stray = e => { if (clicked && isList(e)) { e.preventDefault(); leave(e.target); } };
}
return antinode;
})();
