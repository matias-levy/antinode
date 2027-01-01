#include "desk.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <cstring>
#if defined(__SSE__) || defined(_M_X64)
#include <xmmintrin.h>
#endif
namespace antinode {
static uint32_t ms() { return (uint32_t)std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
/* The very smallest numbers a processor can hold are slow to work with and far below hearing. While the sound is made they count as nothing. */
struct Tiny {
#if defined(__SSE__) || defined(_M_X64)
  unsigned was = _mm_getcsr(); Tiny() { _mm_setcsr(was | 0x8040); } ~Tiny() { _mm_setcsr(was); }
#elif defined(__aarch64__)
  uint64_t was; Tiny() { __asm__ volatile("mrs %0, fpcr" : "=r"(was)); const uint64_t on = was | (1ull << 24); __asm__ volatile("msr fpcr, %0" : : "r"(on)); } ~Tiny() { __asm__ volatile("msr fpcr, %0" : : "r"(was)); }
#endif
};

/* ---------- Knobs ----------
   What came later is at the end of the list, as some hosts know a knob by where it is in there. */
int Desk::knobAt(int i) { if (i == 0) return KIT_CHOICE; if (i <= GLOBALS) return i - 1; i -= GLOBALS + 1; if (i < MOST * PAD_KNOBS) return padKnob(i / PAD_KNOBS, i % PAD_KNOBS); i -= MOST * PAD_KNOBS; if (i < MOST * SPOTS) return padKnob(i / SPOTS, PLACE + i % SPOTS); i -= MOST * SPOTS; return nodeKnob(i / KEYS, i % KEYS); }
int Desk::indexOf(int k) { if (k == KIT_CHOICE) return 0; if (k >= 0 && k < GLOBALS) return k + 1; const int p = padOf(k); if (p < 0) return -1; if (isNode(k)) return GLOBALS + 1 + MOST * (PAD_KNOBS + SPOTS) + p * KEYS + (k - NODE) % PAD_STEP; const int n = (k - PAD) % PAD_STEP; return GLOBALS + 1 + (n < PAD_KNOBS ? p * PAD_KNOBS + n : MOST * PAD_KNOBS + p * SPOTS + n - PLACE); }
static const int LAST_KIT = (int)presets().size() - 1;
void Desk::values(const Kit &k, double *v) { v[0] = k.preset(); for (int i = 1; i < KNOBS; i++) v[i] = k.get(knobAt(i)); }
std::string Desk::shapeOf(const Kit &k) { std::string s; for (const Row &w : k.rows) s += std::to_string(w.ch) + (w.drum ? "d" : "c") + std::to_string(w.type()) + " "; return s; }

Desk::Desk() { for (auto &v : wanted) v = 0; for (auto &v : changed) v = 0; for (int i = 0; i < KNOBS; i++) byWindow[i] = bySound[i] = ms() - 100000; for (int i = 0; i < MACROS; i++) { wantMacro[i] = 0; byWindowM[i] = bySoundM[i] = ms() - 100000; } for (auto &v : midiCC) v = 0; for (int i = 0; i < MOST; i++) { glow[i] = 0; glowCh[i] = 0; midiVel[i] = midiPoly[i] = 0; srcRand[i] = 0; for (int k = 0; k < ADSRS; k++) { srcAdsr[i][k] = 0; srcStage[i][k] = 0; } for (auto &v : moves[i]) v = 0; } for (int i = 0; i < LFOS; i++) { srcLfo[i] = 0; srcPhase[i] = 0; srcHold[i] = srcNext[i] = srcPrev[i] = srcOlder[i] = .5f; } mods.luck = (uint32_t)std::chrono::steady_clock::now().time_since_epoch().count() | 1u; written(); }
void Desk::written() { Known &k = known[++letter % 32]; values(kit, k.knobs); k.shape = shapeOf(kit); k.letter = letter; stale = false; }      /* with the lock held: the kit as it is now goes to the window */
Desk::~Desk() { deactivate(); }

void Desk::apply(int k, double x) {                                   /* with the lock held */
  if (k == KIT_CHOICE) { const int i = (int)std::lround(clamp(x, 0, 1) * LAST_KIT); if (i == kit.preset()) return; kit.load(i); shifted = true; }
  else { if (!kit.has(k) || std::fabs(kit.toTurn(k, kit.get(k)) - x) < 1e-6) return; const int w = padOf(k); const bool hat = isPad(k, TIGHT) && !kit.rows[w].drum && kit.rows[w].type() == HAT; const std::string was = hat ? kit.rowName(w) : ""; kit.set(k, kit.toValue(k, x)); if (hat && kit.rowName(w) != was) shifted = true; }      /* a hat is named after how open it is */
  version++; stale = true;
}
void Desk::takeTurns() { if (stepped.exchange(false, std::memory_order_acquire) && kit.S.pads == 2) { kit.S.pads = 1; version++; stale = dirtied = true; } for (int j = 0; j < (int)(sizeof changed / sizeof *changed); j++) { uint32_t bits = changed[j].exchange(0, std::memory_order_acquire); for (int b = 0; bits; b++, bits >>= 1) if (bits & 1) { const int k = knobAt(j * 32 + b); if (isSpot(k)) { const int p = padOf(k), n = (k - PAD) % PAD_STEP - PLACE; moved[p][n] = moves[p][n].load(std::memory_order_acquire); } apply(k, wanted[j * 32 + b].load(std::memory_order_relaxed)); } } uint32_t bits = changedMacro.exchange(0, std::memory_order_acquire); for (int i = 0; bits; i++, bits >>= 1) if (bits & 1) { kit.macros.macros[i].value = clamp(wantMacro[i].load(std::memory_order_relaxed), 0, 1); version++; stale = true; } }      /* counted before it is read: what is read is then never older than the count says */
bool Desk::turn(int k, double x) {
  if (const int m = macroOf(k); m >= 0) { const uint32_t t = ms(); if (t - byWindowM[m] < 300) return false; bySoundM[m] = t; wantMacro[m].store((float)x, std::memory_order_relaxed); changedMacro.fetch_or(1u << m, std::memory_order_release); midiGen.fetch_add(1, std::memory_order_release); bell.ring(); return true; }
  const int i = indexOf(k); if (i < 0) return false; const uint32_t t = ms(); if (t - byWindow[i] < 300) return false;      /* the window has just said so itself, and this is the host saying it back */
  bySound[i] = t; wanted[i].store((float)x, std::memory_order_relaxed); if (isSpot(k)) moves[padOf(k)][(k - PAD) % PAD_STEP - PLACE].fetch_add(1, std::memory_order_release); changed[i / 32].fetch_or(1u << (i % 32), std::memory_order_release); if (anyMacros()) { midiGen.fetch_add(1, std::memory_order_release); } bell.ring(); return true;
}
double Desk::turned(int k) { std::lock_guard<std::mutex> g(lock); takeTurns(); if (const int m = macroOf(k); m >= 0) return kit.macros.macros[m].value; return k == KIT_CHOICE ? (double)kit.preset() / LAST_KIT : kit.toTurn(k, kit.get(k)); }
void Desk::turnFromHost(int k, double x) {
  if (const int m = macroOf(k); m >= 0) { const uint32_t t = ms(); std::lock_guard<std::mutex> g(lock); takeTurns(); if (t - byWindowM[m] >= 300 && t - bySoundM[m] >= 250) { kit.macros.macros[m].value = clamp(x, 0, 1); version++; stale = true; bell.ring(); } return; }
  const int i = indexOf(k); if (i < 0) return; const uint32_t t = ms(); bool tell = false; { std::lock_guard<std::mutex> g(lock); takeTurns(); if (t - byWindow[i] >= 300 && t - bySound[i] >= 250) { apply(k, x); bell.ring(); } tell = shifted; shifted = false; } if (tell && host) host->renamed();
}
void Desk::choose(int i) { { std::lock_guard<std::mutex> g(lock); takeTurns(); if (!kit.load(i)) return; version++; stale = true; shifted = false; } bell.ring(); if (host) host->renamed(); }
std::string Desk::text(int k, double x) { if (isMacro(k)) { char b[16]; snprintf(b, sizeof b, "%d%%", (int)std::lround(clamp(x, 0, 1) * 100)); return b; } std::lock_guard<std::mutex> g(lock); return k == KIT_CHOICE ? presets()[(size_t)std::lround(clamp(x, 0, 1) * LAST_KIT)].name : kit.has(k) ? kit.words(k, kit.toValue(k, x)) : "–"; }
/* What a person typed for a knob: a word it can say, or the number nearest to one. */
bool Desk::read(int k, const std::string &s, double &x) { if (isMacro(k)) { const std::string t = s; char *end = nullptr; const double v = std::strtod(t.c_str(), &end); if (end == t.c_str()) return false; x = clamp(t.find('%') != std::string::npos || v > 1 ? v / 100 : v, 0, 1); return true; }
  const auto low = [](std::string t) { std::string o; for (char c : t) if (c != ' ') o += (char)std::tolower((unsigned char)c); return o; }; const auto number = [&](const std::string &t, double &v) { const std::string q = low(t); Json j; size_t n = 0; while (n < q.size() && std::strchr("+-.0123456789", q[n])) n++; if (!n || !Json::read(q.substr(0, n), j)) return false; v = j.num * (q.compare(n, 2, "ms") == 0 ? .001 : 1); return true; };
  const int steps = k == KIT_CHOICE ? LAST_KIT : 5000; const std::string want = low(s); double v = 0, w = 0, best = 1e30; const bool num = number(s, v); int from = -1, to = -1; bool exact = false;      /* several places can read the same: it takes the middle one */
  for (int i = 0; i <= steps; i++) { const std::string t = text(k, (double)i / steps); if (low(t) == want) { if (!exact) from = i; exact = true; to = i; } else if (!exact && k != KIT_CHOICE && num && number(t, w)) { const double off = std::fabs(w - v); if (off < best) { best = off; from = to = i; } else if (off == best && to == i - 1) to = i; } }
  if (from < 0) return false; x = from == 0 ? 0 : to == steps ? 1 : (from + to) / 2. / steps; return true;      /* and "off" is all the way off */
}
std::string Desk::title(int k) { if (k == KIT_CHOICE) return "Kit"; if (const int m = macroOf(k); m >= 0) { std::lock_guard<std::mutex> g(lock); return kit.macros.macros[m].name.empty() ? "Macro " + std::to_string(m + 1) : kit.macros.macros[m].name; } std::lock_guard<std::mutex> g(lock); return kit.name(k); }

/* ---------- A song's own copy ----------
   Whatever the host said before it opened the song was meant for the last one, where the notes land too. */
std::string Desk::save() { std::lock_guard<std::mutex> g(lock); takeTurns(); return kit.state().text(); }
bool Desk::load(const std::string &s) { Json j; if (!Json::read(s, j)) return false; { std::lock_guard<std::mutex> g(lock); for (auto &c : changed) c = 0; changedMacro = 0; stepped = dirtied = false; for (int i = 0; i < MOST; i++) for (int k = 0; k < SPOTS; k++) moved[i][k] = moves[i][k].load(std::memory_order_acquire); if (!kit.restore(j, false)) return false; version++; stale = true; shifted = false; } bell.ring(); return true; }

/* ---------- The worker ---------- */
std::string Desk::roomKey() const { const House h = kit.house(); std::string k = std::to_string(h.V); for (double t : h.t60) k += " " + std::to_string(t); return k; }
void Desk::fillLive() {
  for (int i = 0; i < MACROS; i++) live.knob[i] = (float)kit.macros.macros[i].value; for (int i = 0; i < 128; i++) live.cc[i] = midiCC[i].load(std::memory_order_relaxed); live.at = midiAT.load(std::memory_order_relaxed); live.bend = midiBend.load(std::memory_order_relaxed);
  for (int i = 0; i < MOST; i++) { live.vel[i] = midiVel[i].load(std::memory_order_relaxed); live.poly[i] = midiPoly[i].load(std::memory_order_relaxed); live.rand[i] = srcRand[i].load(std::memory_order_relaxed); for (int k = 0; k < ADSRS; k++) live.adsr[i][k] = srcAdsr[i][k].load(std::memory_order_relaxed); }
  for (int i = 0; i < LFOS; i++) live.lfo[i] = srcLfo[i].load(std::memory_order_relaxed);
}
void Desk::clock(double tempo, double ppq, bool playing) { if (tempo > 1) bpm.store(tempo, std::memory_order_relaxed); songPpq.store(ppq, std::memory_order_relaxed); rolling.store(playing ? 1 : 0, std::memory_order_relaxed); }
void Desk::soundLive(MacroLive &now) {
  now = {}; if (!book) return;
  for (int i = 0; i < MACROS; i++) now.knob[i] = book->macros[i].value;
  for (int i = 0; i < 128; i++) now.cc[i] = midiCC[i].load(std::memory_order_relaxed); now.at = midiAT.load(std::memory_order_relaxed); now.bend = midiBend.load(std::memory_order_relaxed);
  for (int i = 0; i < MOST; i++) { now.vel[i] = midiVel[i].load(std::memory_order_relaxed); now.poly[i] = midiPoly[i].load(std::memory_order_relaxed); now.rand[i] = mods.rand[i]; for (int k = 0; k < ADSRS; k++) now.adsr[i][k] = (float)mods.env[i][k].level; }
  for (int i = 0; i < LFOS; i++) now.lfo[i] = (float)lfoOut(heardLfo[i], mods.phase[i], mods.prev[i], mods.hold[i], mods.next[i]);
}
void Desk::hearHeard(const uint64_t *ch, int rows) {
  if (!book) { for (int i = 0; i < LFOS; i++) heardLfo[i] = LfoSet{}; for (int i = 0; i < MOST; i++) for (int k = 0; k < ADSRS; k++) heardEnv[i][k] = AdsrSet{}; return; }
  MacroLive now{}; soundLive(now); heardMods(*book, now, ch, rows, heardLfo, heardEnv);
}
void Desk::hearSources() {
  for (int i = 0; i < LFOS; i++) { srcPhase[i].store((float)mods.phase[i], std::memory_order_relaxed); srcHold[i].store(mods.hold[i], std::memory_order_relaxed); srcNext[i].store(mods.next[i], std::memory_order_relaxed); srcPrev[i].store(mods.prev[i], std::memory_order_relaxed); srcOlder[i].store(mods.older[i], std::memory_order_relaxed); srcLfo[i].store((float)lfoOut(heardLfo[i], mods.phase[i], mods.prev[i], mods.hold[i], mods.next[i]), std::memory_order_relaxed); }
  for (int i = 0; i < MOST; i++) { srcRand[i].store(mods.rand[i], std::memory_order_relaxed); for (int k = 0; k < ADSRS; k++) { srcAdsr[i][k].store((float)mods.env[i][k].level, std::memory_order_relaxed); srcStage[i][k].store(mods.env[i][k].stage, std::memory_order_relaxed); } }
}
void Desk::tickMods() {
  const Shot *s = player ? player->shot() : nullptr; uint64_t ch[MOST]; const int rows = s ? (int)s->rows.size() : 0; for (int i = 0; i < MOST; i++) ch[i] = i < rows ? s->rows[i].ch : 0;
  hearHeard(ch, rows); if (!book) { hearSources(); followLevel(); return; } const double dt = 64 / std::max(rate, 1.);
  tickLfos(mods, heardLfo, dt, bpm.load(std::memory_order_relaxed), songPpq.load(std::memory_order_relaxed), rolling.load(std::memory_order_relaxed) != 0);
  tickAdsrs(mods, heardEnv, dt); hearSources(); followLevel();
  if ((macrosNeedFollow(*book) || watched) && ++followWait >= std::max(1, (int)(rate / 64 / 40))) { followWait = 0; midiGen.fetch_add(1, std::memory_order_release); bell.ring(); }
}
void Desk::followLevel() {
  if (!player) return; const Shot *s = player->shot(); if (!s) return; uint64_t ch[MOST]; const int rows = (int)s->rows.size(); for (int i = 0; i < MOST; i++) ch[i] = i < rows ? s->rows[i].ch : 0;
  MacroLive now{}; if (book) soundLive(now);
  for (int i = 0; i < rows; i++) player->loud(i, book ? heardLevel(*book, now, ch, rows, i, s->rows[i].drum, s->rows[i].baseLevel) : s->rows[i].level);
}
bool Desk::anyMacros() const { return !macrosIdle(kit.macros); }
void Desk::publishBook() { delete nextBook.exchange(new MacroBook(kit.macros), std::memory_order_acq_rel); }
void Desk::buildShot() {
  fillLive(); Kit next = kit; next.reuseBuilt(cache); applyMacros(next, next.macros, live); for (int i = 0; i < (int)next.rows.size(); i++) if (!next.sameHeard(i, cache)) next.rows[i].stale = true; cache = next; const auto s = cache.shot(filters); for (size_t i = 0; i < s->rows.size() && i < kit.rows.size(); i++) { std::copy(moved[i], moved[i] + SPOTS, s->rows[i].moves); s->rows[i].baseLevel = kit.rows[i].level; } built = version; midiSeen = midiGen.load(std::memory_order_acquire); publishBook(); delete nextShot.exchange(new Shot(std::move(*s)), std::memory_order_acq_rel);
}      /* with the lock held. The kit itself keeps the base of every knob; the shot hears what the macros add */
void Desk::buildEcho() { std::lock_guard<std::mutex> e(echoLock); House h; std::string key; { std::lock_guard<std::mutex> g(lock); h = kit.house(); key = roomKey(); } if (key == echoKey) return; auto *q = new Echo; tailOf(h, rate, q->l, q->r, &cancel); if (cancel) { delete q; return; } echoKey = key; delete nextEcho.exchange(q, std::memory_order_acq_rel); }
void Desk::sweep() { std::lock_guard<std::mutex> g(broom); const Shot *s; while (oldShots.take(s)) delete s; const Echo *e; while (oldEchoes.take(e)) delete e; const MacroBook *m; while (oldBooks.take(m)) delete m; const Sitting *a; while (oldSeats.take(a)) delete a; }
void Desk::work() {
  int wait = -1; std::string settling; uint32_t since = 0;
  for (;;) {
    bell.wait(wait); wait = -1; if (quitting) return; sweep(); if (bouncing) continue; std::string key; { std::lock_guard<std::mutex> g(lock); takeTurns(); if (version != built || midiGen.load(std::memory_order_acquire) != midiSeen) buildShot(); key = roomKey(); }
    bool same; { std::lock_guard<std::mutex> e(echoLock); same = key == echoKey; } if (same) { settling.clear(); continue; } if (key != settling) { settling = key; since = ms(); }      /* the echo is worked out once the walls have stopped moving */
    const int left = 80 - (int)(ms() - since); if (left > 0) { wait = left; continue; } buildEcho(); settling.clear();
  }
}
/* A hit rings for less than 5 seconds for each unit of decay, down to a thousandth of full loudness: measured on every kit, with everything hit at once as hard as it goes. */
double Desk::tail() { std::lock_guard<std::mutex> g(lock); takeTurns(); double most = 0; for (const Row &w : kit.rows) most = std::max(most, w.drum ? w.d.decay : w.c.decay); return clamp(5 * most, 12, 100); }
static int timesAt(double r) { int n = 1; while (r / n >= 88200 && n < 8) n *= 2; return n; }
int Desk::lateAt(double r) { Upsampler u; u.make(timesAt(r)); return u.late(); }
void Desk::activate(double r) {
  deactivate(); std::lock_guard<std::mutex> p(stage); times = timesAt(r); rate = r / times; for (auto &u : up) u.make(times); more.reset(times > 1 ? new Upsampler[2 * OUTS] : nullptr); for (int i = 0; more && i < 2 * OUTS; i++) more[i].make(times); full = 0; std::fill(wet, wet + OUTS, 0); player = std::make_unique<Player>(); player->begin(rate); player->chance((uint64_t)std::chrono::steady_clock::now().time_since_epoch().count() % 2147483646 + 1); filters.make(rate); have = at = 0; lastQuiet = true; hushed = false; held = 0; late = Hand{};
  { std::lock_guard<std::mutex> g(lock); kit.refit(); cache.refit(); takeTurns(); buildShot(); } echoKey.clear(); cancel = false; buildEcho();
  { const Tiny tiny; pickUp(); for (int i = 0; i < 20000 && player->building(); i++) player->step(); }      /* a room is taken in a little at a time, which takes a tenth of a second. A song that opens on a drum must not open in the dry */
  quitting = false; worker = std::thread([this] { work(); });
}
void Desk::deactivate() {
  std::lock_guard<std::mutex> p(stage); if (worker.joinable()) { quitting = true; cancel = true; bell.ring(); worker.join(); } if (!player) return; sweep(); delete nextShot.exchange(nullptr); delete nextEcho.exchange(nullptr); delete nextBook.exchange(nullptr); delete book; book = nullptr; Hand h; while (hands.take(h)) delete h.at; delete late.at; late = Hand{}; player.reset(); echoKey.clear();
}

/* ---------- The sound ---------- */
void Desk::takeHand(const Hand &h) {
  if (!h.ch) { for (int i = 0; i < held; i++) if (holding[i].token == h.token) { player->letGo(holding[i].id); gateAdsr(mods, holding[i].row, false); hearSources(); holding[i] = holding[--held]; } return; }
  const Shot *s = player->shot(); int row = -1; for (int i = 0; s && i < (int)s->rows.size(); i++) if (s->rows[i].ch == h.ch) row = i;
  if (row < 0) { if (late.at) oldSeats.put(late.at); late = h; lateFor = (int)(.25 * rate / 64); return; }      /* a piece the sound has not heard of yet. It is on its way */
  applyHit(row, clamp(h.force / 2, 0, 1)); const int id = player->hit(row, h.r, h.a, h.force, h.at, false); player->clearOnce(); if (h.at) oldSeats.put(h.at); bell.ring(); if (!id) return; if (held == 32) { player->letGo(holding[0].id); gateAdsr(mods, holding[0].row, false); holding[0] = holding[--held]; } holding[held++] = { h.token, id, row };
}
void Desk::pickUp() {
  if (nextBook.load(std::memory_order_relaxed) && !oldBooks.full()) if (const MacroBook *m = nextBook.exchange(nullptr, std::memory_order_acq_rel)) { if (book) oldBooks.put(book); book = m; }
  if (nextShot.load(std::memory_order_relaxed) && !oldShots.full()) if (const Shot *s = nextShot.exchange(nullptr, std::memory_order_acq_rel)) { if (const Shot *old = player->wear(s)) { oldShots.put(old); bell.ring(); } if (late.ch) { const Hand h = late; late = Hand{}; player->open(s->apart ? listening : 0); takeHand(h); } }
  if (nextEcho.load(std::memory_order_relaxed) && !oldEchoes.full()) if (const Echo *e = nextEcho.exchange(nullptr, std::memory_order_acq_rel)) if (const Echo *old = player->hang(e)) { oldEchoes.put(old); bell.ring(); }
  if (!oldEchoes.full()) if (const Echo *e = player->finished()) { oldEchoes.put(e); bell.ring(); }
  if (const Shot *s = player->shot()) player->open(s->apart ? listening : 0);      /* before any hit, so that the hit is on the right output from its first sample */
  if (hushed.exchange(false)) player->silence(); if (late.ch && lateFor <= 0) { oldSeats.put(late.at); late = Hand{}; } Hand h; while (!oldSeats.full() && hands.take(h)) takeHand(h);
}
void Desk::step(bool &loud) {
  followLevel();
  if (late.ch) lateFor--;
  unsigned some = 0; if (player->resting()) { full = 0; std::fill(wet, wet + OUTS, 0); if (!lastQuiet) { for (auto &u : up) u.make(times); std::memset(ready, 0, sizeof ready); lastQuiet = true; } } else { player->step(); up[0].run(player->left(), ready[0]); up[1].run(player->right(), ready[1]); lastQuiet = false; loud = true; some = (unsigned)player->sounding(); }
  if (some | full) for (int o = 0; o < OUTS; o++) {
    static const float none[64] = {}; const bool on = some >> o & 1; if (on) wet[o] = more ? 2 : 0; else if (wet[o] > 0) wet[o]--; else { full &= ~(1u << o); continue; } full |= 1u << o;
    for (int i = 0; i < 2; i++) { const float *x = on ? player->own(o, i) : none; if (more) more[2 * o + i].run(x, apart[o][i]); else std::memcpy(apart[o][i], x, sizeof none); }
  }
  tickMods();
  if (watched && ++sinceGlow >= (int)(.045 * rate / 64)) { sinceGlow = 0; uint64_t ch[MOST]; float v[MOST]; const int n = player->resting() ? 0 : player->glow(ch, v); for (int i = 0; i < MOST; i++) { glowCh[i].store(i < n ? ch[i] : 0, std::memory_order_relaxed); glow[i].store(i < n ? v[i] : 0, std::memory_order_relaxed); } }
}
bool Desk::play(float *l, float *r, int n, const Note *notes, int count, Outs *outs) {
  listening = outs ? outs->asked : 0; if (outs) outs->loud = 0; const auto others = [&](int i, int m, bool any) { for (int o = 0; outs && o < OUTS; o++) if (outs->asked >> o & 1) { const bool on = any && full >> o & 1; if (on) outs->loud |= 1u << o; for (int side = 0; side < 2; side++) { float *to = outs->to[o][side] + i; if (on) std::memcpy(to, apart[o][side] + at, m * sizeof(float)); else std::memset(to, 0, m * sizeof(float)); } } };
  if (!player) { for (int i = 0; i < count; i++) if (notes[i].knob >= CONTROL) midi(notes[i].knob - CONTROL, notes[i].velocity); else if (notes[i].knob >= 0) turn(notes[i].knob, notes[i].velocity); others(0, n, false); if (l) std::memset(l, 0, n * sizeof(float)); if (r) std::memset(r, 0, n * sizeof(float)); return false; } const Tiny tiny; bool loud = !lastQuiet;
  if (bouncing) { std::string room; { std::lock_guard<std::mutex> g(lock); takeTurns(); if (version != built || midiGen.load(std::memory_order_acquire) != midiSeen) buildShot(); room = roomKey(); } bool same; { std::lock_guard<std::mutex> e(echoLock); same = room == echoKey; } if (!same) buildEcho(); sweep(); }      /* nobody is listening while a song is written to a file, so there is time to do everything at once and in order */
  pickUp(); const int whole = 64 * times; int k = 0; const auto give = [&](const Note &q) { if (q.knob >= CONTROL) { const int c = q.knob - CONTROL; if (c >= 0 && c < 128) midi(c, q.velocity); else if (c == MIDI_AT) midi(MIDI_AT, q.velocity); else if (c == MIDI_BEND) midi(MIDI_BEND, q.velocity); if (c == PEDAL || c == SNARE_SPOT || c == RIDE_SPOT || c == TOM_SPOT) { player->control(c, q.velocity); if (c == PEDAL && q.velocity > 0 && player->shot() && player->shot()->pads == 2) { stepped.store(true, std::memory_order_release); bell.ring(); } } } else if (q.knob == GRAB) { poly(q.note, q.velocity); player->grab(q.note, q.velocity); } else if (q.knob >= 0) { if (turn(q.knob, q.velocity) && isSpot(q.knob)) player->aim(padOf(q.knob), (q.knob - PAD) % PAD_STEP, (float)q.velocity, moves[padOf(q.knob)][(q.knob - PAD) % PAD_STEP - PLACE].load(std::memory_order_relaxed)); } else if (q.velocity > 0) { hearNote(q.note, q.velocity); player->note(q.note, q.velocity); player->clearOnce(); } else { hearOff(q.note); player->noteOff(q.note); } };
  for (int i = 0; i < n;) { if (at == have) { while (k < count && notes[k].at <= i) give(notes[k++]); step(loud); have = whole; at = 0; } const int m = std::min(n - i, have - at); if (l) std::memcpy(l + i, ready[0] + at, m * sizeof(float)); if (r) std::memcpy(r + i, ready[1] + at, m * sizeof(float)); others(i, m, true); i += m; at += m; }
  while (k < count) give(notes[k++]); return loud;
}

/* ---------- The window ---------- */
std::string Desk::boot() {
  Json j = Json::thing(); { std::lock_guard<std::mutex> g(lock); if (!kit.view) kit.view = Store::one().look(); j.put("state", kit.state()); written(); j.put("letter", letter); heard = 0; } const int seen = Store::one().changes; Json own = Store::one().kits(); const bool many = own.text().size() > 500000; kitsSeen = many ? seen - 1 : seen; j.put("late", many).put("kits", many ? Json::array() : std::move(own));      /* Windows takes a page of no more than 2 MB. Hundreds of kits come with the first news instead, and late says so */
  { std::lock_guard<std::mutex> p(stage); Struck1 s; if (player) while (player->told.take(s)) {} } watched = true; midiTold = midiGen.load(std::memory_order_relaxed) - 1; toldAt = ms(); return j.text();
}
/* As layout() in window.js works it out, on a screen with two dots to a pixel. */
void Desk::windowSize(double &w, double &h) { std::lock_guard<std::mutex> g(lock); if (!kit.view) kit.view = Store::one().look(); const double z = kit.view["zoom"].in(.6, 2, 1), s = std::max(1., std::floor(48 * z * 2 + .001)) / 2, p = std::max(1., std::floor(4 * z * 2 + .5)) / 2; w = std::ceil((kit.view["fold"].num ? 12 : 20) * s + p); h = std::ceil(11 * s + 10 * p); }
void Desk::endTouches() { const auto l = std::move(touching); touching.clear(); if (host) for (int i : l) host->end(knobAt(i)); }
void Desk::windowGone() { watched = gripped = false; endTouches(); }
Desk::Wish Desk::wish() { const Wish w = want; want = Wish{}; return w; }
void Desk::tellKnobs(const std::vector<int> &l) { for (int i : l) byWindow[i] = ms(); touchedAt = ms(); if (!host) return; for (int i : l) if (std::find(touching.begin(), touching.end(), i) == touching.end()) { touching.push_back(i); host->begin(knobAt(i)); } for (int i : l) host->perform(knobAt(i), turned(knobAt(i))); }
/* The kit as the window has it now. The host may have turned other knobs since the window last heard, and those stay turned. */
void Desk::merge(const Json &j, int read) {
  std::vector<int> moved, macroMoved; bool renamed = false, other = false, midiDirty = false; const auto plain = [](Json s) { for (const char *k : { "view", "sel", "edited" }) s.put(k, Json()); for (auto &p : s.all) if (p.first == "rows") for (Json &w : p.second.list) w.put("spot", Json()); return s.text(); };
  {
    std::lock_guard<std::mutex> g(lock); takeTurns(); const uint32_t t = ms(); Kit next = kit; if (!next.restore(j, true)) return; next.S.pads = kit.S.pads;      /* whether a drum kit is playing is for the pedal to say, and the window knows nothing of it */
    Known &was = base; if (was.letter != read) was = known[read % 32].letter == read ? known[read % 32] : known[letter % 32]; if (was.letter != letter) stale = true;      /* a letter passed this one on the way, so the window is told once more how things stand */
    const std::string mine = shapeOf(kit), theirs = shapeOf(next); if (mine != was.shape && theirs == was.shape) { stale = true; return; }      /* the host has put on another kit meanwhile */
    double before[KNOBS], now[KNOBS], said[KNOBS]; values(kit, before); values(next, now); std::copy(now, now + KNOBS, said); const auto differ = [](double a, double b) { return std::fabs(a - b) > 1e-9 * (1 + std::fabs(a)); };
    for (int i = 1; i < KNOBS; i++) if ((theirs == mine || knobAt(i) < PAD) && differ(before[i], was.knobs[i]) && !differ(now[i], was.knobs[i])) { next.set(knobAt(i), before[i]); now[i] = before[i]; stale = true; }
    renamed = theirs != mine; for (int i = 0; i < KNOBS; i++) if (differ(now[i], before[i])) { if (!renamed || !i) moved.push_back(i); else byWindow[i] = ms(); } for (int i : moved) byWindow[i] = ms();
    for (int i = 0; i < MACROS; i++) { const double a = kit.macros.macros[i].value, b = next.macros.macros[i].value; if (differ(a, b) && t - bySoundM[i] < 250) next.macros.macros[i].value = a; else if (differ(a, next.macros.macros[i].value)) { macroMoved.push_back(i); byWindowM[i] = t; } }
    midiDirty = mapsMidiKey(kit.macros) != mapsMidiKey(next.macros);
    if (moved.empty() && macroMoved.empty() && !renamed) other = plain(kit.state()) != plain(next.state());
    kit = std::move(next); version++; std::copy(said, said + KNOBS, was.knobs); was.shape = theirs; for (size_t i = 0; i < kit.rows.size() && i < j["rows"].list.size(); i++) if ((double)kit.rows[i].ch != j["rows"][(int)i]["ch"].num) stale = true;
    if (midiDirty) midiGen.fetch_add(1, std::memory_order_release);
  }
  bell.ring(); if (renamed && host) host->renamed(); tellKnobs(moved); if (host) for (int i : macroMoved) { host->begin(macroKnob(i)); host->perform(macroKnob(i), turned(macroKnob(i))); host->end(macroKnob(i)); } if ((renamed || other) && host) host->dirty(); if (midiDirty && host) host->midiMapped();
}
void Desk::hear(const std::string &message) {
  Json j; if (!Json::read(message, j)) return; const std::string &t = j["t"].str;
  if (t == "state") { heard = (int)j["post"].in(0, 2e9, 0); merge(j["state"], (int)j["letter"].in(0, 2e9, 0)); }      /* heard first: the host is told things in there, and may let a letter leave meanwhile */
  else if (t == "hit") {
    Hand h{}; h.ch = (uint64_t)j["ch"].in(1, 1e15, 0); h.token = (int)j["id"].in(0, 2e9, 0); h.r = (float)j["r"].in(0, 1.2, 0); h.a = (float)j["a"].in(-10, 10, 0); h.force = (float)j["f"].in(.02, 2, .75); if (!h.ch) return; std::lock_guard<std::mutex> p(stage); if (!player) return; auto s = std::make_unique<Sitting>();
    { std::lock_guard<std::mutex> g(lock); Row *w = nullptr; for (Row &v : kit.rows) if (v.ch == h.ch) w = &v; if (!w) return; if (w->drum) placeOn(h.r, s->drum); else if (w->cm) placeOn(h.r, *w->cm, s->cymbal); else s.reset(); } h.at = s.get();      /* changed this very moment and not worked out yet: it sounds where it is usually hit */
    if (hands.put(h)) s.release();
  } else if (t == "up") { Hand h{}; h.token = (int)j["id"].in(0, 2e9, 0); std::lock_guard<std::mutex> p(stage); if (player) hands.put(h); }
  else if (t == "hold") { gripped = j["on"].num != 0; if (!gripped) endTouches(); }
  else if (t == "size") { want.w = j["w"].in(100, 6000, 0); want.h = j["h"].in(100, 6000, 0); want.resize = want.w > 0 && want.h > 0; }
  else if (t == "type") want.typing = j["on"].num != 0; else if (t == "look") Store::one().keepLook(j["view"]);
  else if (t == "keep") { const bool ok = Store::one().save(j["kit"]); if (ok) kitsSeen++; Json l = Json::array(); l.add(j["kit"]["id"]).add(ok); saved.add(l); } else if (t == "drop") { if (Store::one().remove(j["id"].str)) kitsSeen++; }
  else if (t == "learn") { learn.store(j["on"].num != 0 ? 1 : 0, std::memory_order_release); }
}
std::string Desk::news() {
  Json j = Json::thing(); const uint32_t t = ms(); bool tell = false, soil = false;
  { std::lock_guard<std::mutex> p(stage); Struck1 s; Json l = Json::array(); for (int i = 0; i < 64 && player && player->told.take(s); i++) { Json q = Json::array(); q.add((double)s.ch).add(std::round(s.r * 1e4) / 1e4).add(std::round(s.a * 1e4) / 1e4).add(std::round(s.force * 1e4) / 1e4); l.add(q); } if (!l.list.empty()) j.put("hits", l); }
  { std::lock_guard<std::mutex> g(lock); tell = shifted; shifted = false; soil = dirtied; dirtied = false; if (stale && t - toldAt >= 45) { j.put("state", kit.state()); written(); j.put("letter", letter).put("heard", heard); toldAt = t; } }
  if (t - glowAt >= 45) { glowAt = t; Json l = Json::array(); bool any = false; for (int i = 0; i < MOST; i++) { const uint64_t ch = glowCh[i].load(std::memory_order_relaxed); const double v = std::round(glow[i].load(std::memory_order_relaxed) * 50) / 50; if (!ch || !(v > 0)) continue; any = true; Json q = Json::array(); q.add((double)ch).add(v); l.add(q); } if (any || glowed) j.put("glow", l); glowed = any; }
  if (Store::one().changes != kitsSeen) { kitsSeen = Store::one().changes; j.put("kits", Store::one().kits()); } if (!saved.list.empty()) { j.put("saved", saved); saved = Json::array(); }
  if (watched && midiGen.load(std::memory_order_acquire) != midiTold) { midiTold = midiGen.load(std::memory_order_relaxed); Json m = Json::thing(), ins = Json::array(), vel = Json::array(), lfos = Json::array(), phases = Json::array(), holds = Json::array(), nexts = Json::array(), prevs = Json::array(), olders = Json::array(), adsrs = Json::array(), stages = Json::array(), rands = Json::array(); { std::lock_guard<std::mutex> g(lock); fillLive(); for (int i = 0; i < MACROS; i++) ins.add(live.knob[i]); m.put("in", ins); Json cc = Json::array(); for (int i = 0; i < 128; i++) if (live.cc[i] > 0 || macrosNeedMidi(kit.macros, i)) { Json q = Json::array(); q.add(i).add(live.cc[i]); cc.add(q); } m.put("cc", cc).put("at", live.at).put("bend", live.bend); for (int i = 0; i < MOST; i++) vel.add(live.vel[i]); m.put("vel", vel); } for (int i = 0; i < LFOS; i++) { lfos.add(srcLfo[i].load(std::memory_order_relaxed)); phases.add(srcPhase[i].load(std::memory_order_relaxed)); holds.add(srcHold[i].load(std::memory_order_relaxed)); nexts.add(srcNext[i].load(std::memory_order_relaxed)); prevs.add(srcPrev[i].load(std::memory_order_relaxed)); olders.add(srcOlder[i].load(std::memory_order_relaxed)); } for (int i = 0; i < MOST; i++) { Json e = Json::array(), st = Json::array(); for (int k = 0; k < ADSRS; k++) { e.add(srcAdsr[i][k].load(std::memory_order_relaxed)); st.add(srcStage[i][k].load(std::memory_order_relaxed)); } adsrs.add(e); stages.add(st); rands.add(srcRand[i].load(std::memory_order_relaxed)); } m.put("lfo", lfos).put("phase", phases).put("hold", holds).put("next", nexts).put("prev", prevs).put("older", olders).put("adsr", adsrs).put("stage", stages).put("rand", rands); j.put("macros", m); }
  if (learnedKind.load(std::memory_order_acquire)) { Json q = Json::thing(); const int kind = learnedKind.exchange(0, std::memory_order_acq_rel); static const char *const N[] = { "", "macro", "knob", "cc", "at", "poly", "bend", "vel" }; q.put("kind", N[kind]).put("id", learnedCtrl.load()).put("x", learnedX.load()).put("body", (double)learnedBody.load()); j.put("learned", q); }
  if (!touching.empty() && !gripped && t - touchedAt > 350) endTouches(); if (tell && host) host->renamed(); if (soil && host) host->dirty(); return j.all.empty() ? "" : j.text();
}
void Desk::midi(int ctrl, double x) {
  x = clamp(x, 0, 1); if (ctrl >= 0 && ctrl < 128) midiCC[ctrl].store((float)x, std::memory_order_relaxed); else if (ctrl == MIDI_AT) midiAT.store((float)x, std::memory_order_relaxed); else if (ctrl == MIDI_BEND) midiBend.store((float)x, std::memory_order_relaxed); else return;
  midiGen.fetch_add(1, std::memory_order_release); bell.ring();
  if (learn.load(std::memory_order_relaxed)) { learnedKind.store(ctrl == MIDI_AT ? IN_AT : ctrl == MIDI_BEND ? IN_BEND : IN_CC, std::memory_order_relaxed); learnedCtrl.store(ctrl < 128 ? ctrl : 0); learnedX.store((float)x); learnedBody.store(0); learn.store(0); }
}
void Desk::poly(int note, double x) {
  const int row = bodyOf(note); if (row >= 0 && row < MOST) midiPoly[row].store((float)clamp(x, 0, 1), std::memory_order_relaxed); midiGen.fetch_add(1, std::memory_order_release); bell.ring();
}
double Desk::midiHeard(int ctrl) const { if (ctrl >= 0 && ctrl < 128) return midiCC[ctrl].load(std::memory_order_relaxed); if (ctrl == MIDI_AT) return midiAT.load(std::memory_order_relaxed); if (ctrl == MIDI_BEND) return midiBend.load(std::memory_order_relaxed); return 0; }
bool Desk::midiUsed(int ctrl) const { if (learn.load(std::memory_order_relaxed) && ctrl >= 0 && ctrl <= MIDI_BEND) return true; std::lock_guard<std::mutex> g(lock); return macrosNeedMidi(kit.macros, ctrl); }
int Desk::bodyOf(int note) const {
  const Shot *s = player ? player->shot() : nullptr; if (!s || note < 0 || note > 127) return -1;
  const auto owns = [](const Seen &w, int m) { return w.low >= 0 && w.high >= w.low ? m >= w.low && m <= w.high : w.note == m; };
  for (int i = 0; i < (int)s->rows.size(); i++) if (owns(s->rows[i], note)) return i;
  if (s->pads == 1 && s->lead[note].row >= 0) return s->lead[note].row; if (s->stand[note] >= 0) for (int i = 0; i < (int)s->rows.size(); i++) if (owns(s->rows[i], s->rows[s->stand[note]].note)) return i; return -1;
}
void Desk::applyHit(int row, double velocity) {
  if (!player || row < 0) return; const Shot *s = player->shot(); if (!s || row >= (int)s->rows.size()) return;
  if (row < MOST) midiVel[row].store((float)clamp(velocity, 0, 1), std::memory_order_relaxed);
  drawRand(mods, row); uint64_t ch[MOST]; for (int i = 0; i < MOST; i++) ch[i] = i < (int)s->rows.size() ? s->rows[i].ch : 0;
  hearHeard(ch, (int)s->rows.size()); gateAdsr(mods, row, true);      /* velocity and the random of this hit are already in, so they can shape the envelope before it starts */
  if (book) { retrigLfos(mods, heardLfo, songPpq.load(std::memory_order_relaxed), rolling.load(std::memory_order_relaxed) != 0); tickAdsrs(mods, heardEnv, 64 / std::max(rate, 1.)); } hearSources();
  if (!book) return;
  MacroLive now{}; soundLive(now);
  double add[1300]; hitMacros(*book, now, ch, (int)s->rows.size(), row, velocity, add, 1300); bool any = false; for (int k = padKnob(row, 0); k < padKnob(row, 0) + PAD_ALL && k < 1300; k++) any |= add[k] != 0;
  const Seen &w = s->rows[row]; const double snares = w.drum && w.dm ? w.dm->p.snares : 0, muffle = w.drum && w.dm ? w.dm->p.muffle : 0, glide = w.drum && w.dm ? w.dm->p.glide : 1;
  double force, level, decay, release, r, a, osnares, omuffle, oglide; bool place, way; hitHeard(w.drum, w.force, w.level, w.decay, w.release, w.r, w.a, snares, muffle, glide, add, 1300, row, force, level, decay, release, r, a, osnares, omuffle, oglide, place, way);
  level = heardLevel(*book, now, ch, (int)s->rows.size(), row, w.drum, w.baseLevel);
  if (any || std::fabs(level - w.level) > 1e-12) player->onceHit(row, force, level, decay, release, r, a, w.drum ? osnares : -1, w.drum ? omuffle : -1, w.drum ? oglide : -1, place, way);
  midiGen.fetch_add(1, std::memory_order_release); bell.ring();
}
void Desk::hearNote(int note, double velocity) {
  /* a note is not a controller: learn waits for a CC, aftertouch or bend, so that hitting a drum does not steal it */
  applyHit(bodyOf(note), velocity);
}
void Desk::hearOff(int note) { gateAdsr(mods, bodyOf(note), false); hearSources(); }
}
