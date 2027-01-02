#include "kit.h"
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstring>
#include <map>
#include <type_traits>
namespace antinode {
/* ---------- The built-in kits ---------- */
const std::vector<Preset> &presets() {
  static const std::vector<Preset> all = [] { static const char *const text[] = {
#include "kits.inc"
  }; std::vector<Preset> out; for (const char *t : text) { Json j; Json::read(t, j); out.push_back({ j["id"].str, j["name"].str, j["family"].str, j }); } return out; }(); return all;
}
/* ---------- Cymbal filters: see fastBank in tests/reference/fast-bank.js ---------- */
void Filters::make(double r) {
  rate = r; std::memset(co, 0, sizeof co); std::memset(leak, 0, sizeof leak); const auto power = [&](int o, double nu) { double g = 1; const double c = std::cos(TAU * nu), s = std::sin(TAU * nu), c2 = std::cos(2 * TAU * nu), s2 = std::sin(2 * TAU * nu); for (int i = o; i < o + 20; i += 5) { const double nr = co[i] + co[i + 2] * c2, ni = co[i + 2] * s2, dr = 1 + co[i + 3] * c + co[i + 4] * c2, di = co[i + 3] * s + co[i + 4] * s2; g *= (nr * nr + ni * ni) / (dr * dr + di * di); } return g; };
  for (int b = 0; b < NB; b++) { K[b] = 0; mid[b] = b ? 160 * std::pow(2, b / 2. + .25) : 0; }
  for (int b = COMBED; b < NB; b++) {
    const int o = (b - COMBED) * 20; const double e0 = std::min(rate * .4, 160 * std::pow(2, b / 2.)), e1 = std::min(e0 * SQRT2, rate * .47), w0 = std::tan(PI * e0 / rate), w1 = std::tan(PI * e1 / rate), bw = w1 - w0, c2 = w0 * w1; mid[b] = std::min(std::sqrt(e0 * e1), rate * .45);
    for (int n = 0; n < 4; n += 2) {
      const double a = (n ? 7 : 5) * PI / 8, pr = std::cos(a) * bw / 2, pi = std::sin(a) * bw / 2, dr = pr * pr - pi * pi - c2, di = 2 * pr * pi, m = std::sqrt(std::hypot(dr, di)), th = std::atan2(di, dr) / 2, rr = m * std::cos(th), ri = m * std::sin(th);
      for (int k = 0; k < 2; k++) { const double p = k ? pr - rr : pr + rr, y = k ? pi - ri : pi + ri, A = 1 - 2 * p + p * p + y * y; const int i = o + (n + k) * 5; co[i] = bw / A; co[i + 2] = -bw / A; co[i + 3] = 2 * (p * p + y * y - 1) / A; co[i + 4] = (1 + 2 * p + p * p + y * y) / A; }
    }
    double k = 0, *from = leak + (b - COMBED) * NB; for (int i = 0; i < 400; i++) { const double nu = (i + .5) / 800, g = power(o, nu); k += g; from[(int)clamp(std::floor(2 * std::log2(nu * rate / 160)), 0, NB - 1)] += g / 400; } K[b] = k / 400;
  }
}
/* Everything the synthesizer needs to keep a cymbal ringing, in the order it reads it: see plate() in tests/reference/fast-bank.js. */
static std::vector<double> packPlate(const Filters &F, const Cymbal &c, double level, double release) {
  const double rate = F.rate; double len[ECHOES], mean = 0; for (int i = 0; i < ECHOES; i++) { len[i] = std::max(8., roundUp(c.D[i] * rate)); mean += len[i]; } mean = mean / ECHOES / rate; const double slow = std::min(c.lo, .35 / mean), want = std::exp(-std::min(c.hi - slow, .7 / mean) * mean);
  const auto cut = [&](double pole, double f) { return (1 - pole) / std::sqrt(1 - 2 * pole * std::cos(TAU * f / rate) + pole * pole); }; double lo = 0, hi = .95; for (int k = 0; k < 30; k++) { const double q = (lo + hi) / 2; if (cut(q, 10000) > want) lo = q; else hi = q; }
  std::vector<double> o; o.reserve(8 + 5 * NB + 2 * ECHOES + 5 * c.modes.size()); for (double v : { c.k, c.pow, c.skip, c.rattle, release, c.main, level, lo }) o.push_back(v); const auto put = [&](const double *p, size_t n) { o.insert(o.end(), p, p + n); }; put(c.up, NB); put(c.w, NB); put(c.a, NB); put(F.K, NB);
  for (int b = 0; b < NB; b++) o.push_back(std::exp(-2 * (b ? -std::log(std::exp(-slow * mean) * cut(lo, F.mid[b])) / mean : slow) * 64 / rate)); put(len, ECHOES); for (double d : len) o.push_back(std::exp(-slow * d / rate));
  for (const Pattern &q : c.modes) o.push_back(q.f); put(c.fades.data(), c.fades.size()); put(c.gl.data(), c.gl.size()); put(c.gr.data(), c.gr.size()); for (const Pattern &q : c.modes) o.push_back(q.band); return o;
}

/* ---------- Pieces ---------- */
Kit::Kit() { load(0); }
Row Kit::make(int kind, int t) {
  Row w; w.ch = next++; w.kind = kind; w.drum = kind == PIECE_DRUM;
  if (kind == PIECE_DRUM) { const DrumBase &b = drumBase(t); w.d.type = t; w.d.size = b.d * 100; w.d.depth = b.depth * 100; w.d.snares = b.snares; w.r = b.hit; w.level = .9; }
  else if (kind == PIECE_CYMBAL) { const CymbalBase &b = cymbalBase(t); w.c.type = t; w.c.size = b.d * 100; w.r = b.hit; w.level = .55; }
  else { w.r = objectBase().hit; w.level = .7; }
  w.d0 = w.d; w.c0 = w.c; w.o0 = w.o; w.level0 = w.level; return w;
}
/* The usual drum map: see MAP in engine.js. */
int Kit::freeNote(const Row &w, const std::vector<Row> &all) const {
  static const std::vector<int> DRUM[] = { { 38, 40, 37 }, { 48, 50, 47, 45 }, { 43, 41 }, { 36, 35 }, { 45, 47, 41, 43 }, { 63, 64, 62 }, { 60, 61 } }, CYM[] = { {}, { 49, 57 }, { 51, 59, 53 }, { 55 }, { 52 } }, HATS[] = { { 42, 44, 46 }, { 44, 46, 42 }, { 46, 44, 42 } };
  const std::vector<int> none, &first = w.kind == PIECE_OBJECT ? none : w.drum ? DRUM[w.d.type] : w.c.type == HAT ? HATS[w.c.open < .15 ? 0 : w.c.open < .6 ? 1 : 2] : CYM[w.c.type]; const auto used = [&](int n) { for (const Row &v : all) if (&v != &w && v.note == n) return true; return false; };
  for (int n : first) if (!used(n)) return n; for (int n = 60; n < 108; n++) if (!used(n)) return n; return 60;
}
void Kit::notes(std::vector<Row> &all) const { for (Row &w : all) if (w.note < 0) w.note = freeNote(w, all); }
/* Electronic kits and drum clips use more notes than a kit has drums: 40 and 37 for the rim of the snare, 44 for a foot on the hi-hat, 22 and 26 for its edge, six different toms. Such a note goes to the first of these that is there: the same sort of drum, still on a usual note of its own. A drum that was moved to another note answers only to that. */
int Kit::standIn(int note) const {
  struct Kin { int note; bool drum; int types; int on[6]; }; const auto of = [](int a, int b = -1, int c = -1) { return 1 << a | (b < 0 ? 0 : 1 << b) | (c < 0 ? 0 : 1 << c); };
  static const int kick = of(KICK), snare = of(SNARE), toms = of(TOM, FLOOR), hat = of(HAT), ride = of(RIDE, HAT), crash = of(CRASH, SPLASH, CHINA);
  static const Kin KIN[] = { { 35, true, kick, { 36 } }, { 36, true, kick, { 35 } }, { 37, true, snare, { 38, 40 } }, { 38, true, snare, { 40, 37 } }, { 40, true, snare, { 38, 37 } },
    { 41, true, toms, { 43, 45, 47, 48, 50 } }, { 43, true, toms, { 41, 45, 47, 48, 50 } }, { 45, true, toms, { 43, 47, 41, 48, 50 } }, { 47, true, toms, { 48, 45, 50, 43, 41 } }, { 48, true, toms, { 50, 47, 45, 43, 41 } }, { 50, true, toms, { 48, 47, 45, 43, 41 } },
    { 22, false, hat, { 42, 44, 46 } }, { 42, false, hat, { 44, 46 } }, { 44, false, hat, { 42, 46 } }, { 26, false, hat, { 46, 44, 42 } }, { 46, false, hat, { 44, 42 } },
    { 51, false, ride, { 59, 53, 42, 44, 46 } }, { 53, false, ride, { 51, 59, 42, 44, 46 } }, { 59, false, ride, { 51, 53, 42, 44, 46 } },
    { 49, false, crash, { 57, 55, 52 } }, { 57, false, crash, { 49, 55, 52 } }, { 55, false, crash, { 57, 49, 52 } }, { 52, false, crash, { 57, 49, 55 } } };
  for (const Kin &k : KIN) if (k.note == note) for (int n : k.on) if (n) for (size_t i = 0; i < rows.size(); i++) if (rows[i].note == n && rows[i].kind == (k.drum ? PIECE_DRUM : PIECE_CYMBAL) && k.types >> rows[i].type() & 1) return (int)i;
  return -1;
}

/* ---------- Outputs ----------
   The same sort of drum has the same output in every kit, so that what somebody has done to the snare in their mixer is still done to the snare when they change kits. All the hi-hats share one, being one pair of cymbals.
   What finds its own places taken gets the first that is free: a drum tries the toms' from the last, a cymbal the other cymbals'. There are as many as there can be pieces, so there always is one. outsOf() in room-model.js is the same. */
const char *const OUT_NAMES[OUTS] = { "Bass drum", "Snare", "Tom 1", "Tom 2", "Tom 3", "Tom 4", "Tom 5", "Hi-hat", "Crash 1", "Crash 2", "Ride", "Other cymbal", "Room mics" };
std::vector<int> Kit::outs() const {
  static const std::vector<int> TOMS{ 3, 4, 5, 6, 7 }, CYM[] = { { 8 }, { 9, 10, 12 }, { 11, 12 }, { 12 }, { 12 } }, KICKS{ 1 }, SNARES{ 2 }, ELSE[] = { { 12, 10, 11, 9, 7, 6, 5, 4, 3, 2, 1, 8 }, { 7, 6, 5, 4, 3, 2, 1, 12, 10, 11, 9, 8 } };
  std::vector<int> o(rows.size(), 0); bool used[MOST + 1] = {}; const auto seek = [&](size_t i, const std::vector<int> &l) { for (int n : l) if (!used[n] || (n == 8 && rows[i].kind == PIECE_CYMBAL && rows[i].c.type == HAT)) { used[n] = true; o[i] = n; return; } };
  for (size_t i = 0; i < rows.size(); i++) seek(i, rows[i].kind == PIECE_OBJECT ? std::vector<int>{} : rows[i].kind == PIECE_CYMBAL || !rows[i].drum ? CYM[rows[i].c.type] : rows[i].d.type == KICK ? KICKS : rows[i].d.type == SNARE ? SNARES : TOMS); for (size_t i = 0; i < rows.size(); i++) if (!o[i]) seek(i, ELSE[rows[i].drum || rows[i].kind == PIECE_OBJECT ? 1 : 0]); return o;
}

/* ---------- Reading and writing ---------- */
template <class T> struct Field { const char *name; double T::*at; };
static const Field<DrumSound> DRUM_FIELDS[] = { { "size", &DrumSound::size }, { "depth", &DrumSound::depth }, { "tight", &DrumSound::tight }, { "muffle", &DrumSound::muffle }, { "snares", &DrumSound::snares }, { "glide", &DrumSound::glide }, { "force", &DrumSound::force }, { "decay", &DrumSound::decay }, { "release", &DrumSound::release } };
static const Field<CymbalSound> CYMBAL_FIELDS[] = { { "size", &CymbalSound::size }, { "thick", &CymbalSound::thick }, { "bell", &CymbalSound::bell }, { "open", &CymbalSound::open }, { "rivets", &CymbalSound::rivets }, { "tape", &CymbalSound::tape }, { "bloom", &CymbalSound::bloom }, { "force", &CymbalSound::force }, { "decay", &CymbalSound::decay }, { "release", &CymbalSound::release } };
static const Field<ObjectSound> OBJECT_FIELDS[] = { { "size", &ObjectSound::size }, { "ratio", &ObjectSound::ratio }, { "rotate", &ObjectSound::rotate }, { "metal", &ObjectSound::metal }, { "muffle", &ObjectSound::muffle }, { "glide", &ObjectSound::glide }, { "pitch2", &ObjectSound::pitch2 }, { "ratio2", &ObjectSound::ratio2 }, { "rotate2", &ObjectSound::rotate2 }, { "mix2", &ObjectSound::mix2 }, { "comb", &ObjectSound::comb }, { "feedback", &ObjectSound::feedback }, { "diffuse", &ObjectSound::diffuse }, { "spread", &ObjectSound::spread }, { "force", &ObjectSound::force }, { "decay", &ObjectSound::decay }, { "release", &ObjectSound::release } };
/* What a number may be. A file can say anything; the sums behind the sound cannot take everything. */
static double sane(const char *f, double v, int kind) { const auto is = [&](const char *n) { return !std::strcmp(f, n); };
  if (kind == PIECE_OBJECT) return is("size") || is("pitch2") ? clamp(v, 40, 800) : is("ratio") || is("ratio2") ? clamp(v, .5, 4) : is("rotate") || is("rotate2") ? clamp(v, .25, 2.5) : is("metal") || is("muffle") || is("mix2") || is("comb") || is("feedback") || is("diffuse") || is("spread") ? clamp(v, 0, 1) : is("decay") ? clamp(v, .02, 20) : is("release") ? clamp(v, .01, 60) : is("force") ? clamp(v, .02, 2) : clamp(v, 0, 4);
  if (kind == PIECE_CYMBAL && is("size")) return clamp(v, 15, 61); if (is("thick")) return clamp(v, .6, 1.7);      /* a bigger or thinner cymbal has more patterns than there is room for */
  return is("size") ? clamp(v, 5, 200) : is("depth") ? clamp(v, 1, 200) : is("tight") ? clamp(v, .2, 4) : is("decay") ? clamp(v, .02, 20) : is("release") ? clamp(v, .01, 60) : is("force") ? clamp(v, .02, 2) : is("open") || is("muffle") || is("rivets") || is("tape") ? clamp(v, 0, 1) : clamp(v, 0, 4); }
template <class T, size_t N> static void readSound(const Json &j, T &s, const Field<T> (&fields)[N], double *list, int n, const char *listName, int kind) {
  for (const auto &f : fields) { const Json &v = j[f.name]; if (v.is(Json::NUMBER) && std::isfinite(v.num)) s.*f.at = sane(f.name, v.num, kind); } const Json &l = j[listName]; if ((int)l.list.size() != n) return; for (const Json &v : l.list) if (!v.is(Json::NUMBER) || !std::isfinite(v.num)) return; for (int i = 0; i < n; i++) list[i] = clamp(l.list[i].num, 0, 8);
}
static void readSound(const Json &j, Row &w, bool first) { if (w.kind == PIECE_OBJECT) { ObjectSound &s = first ? w.o0 : w.o; readSound(j, s, OBJECT_FIELDS, s.levels, OBJECT_KEYS, "levels", PIECE_OBJECT); } else if (w.drum) { DrumSound &s = first ? w.d0 : w.d; readSound(j, s, DRUM_FIELDS, s.levels, KEYS, "levels", PIECE_DRUM); } else { CymbalSound &s = first ? w.c0 : w.c; readSound(j, s, CYMBAL_FIELDS, s.bands, OCTAVES, "bands", PIECE_CYMBAL); } }
static Json writeSound(const Row &w, bool first) {
  Json j = Json::thing(), l = Json::array(); j.put(w.kindId(), w.typeId());
  if (w.kind == PIECE_OBJECT) { const ObjectSound &s = first ? w.o0 : w.o; for (const auto &f : OBJECT_FIELDS) j.put(f.name, s.*f.at); for (double v : s.levels) l.add(v); j.put("levels", l); }
  else if (w.drum) { const DrumSound &s = first ? w.d0 : w.d; for (const auto &f : DRUM_FIELDS) j.put(f.name, s.*f.at); for (double v : s.levels) l.add(v); j.put("levels", l); } else { const CymbalSound &s = first ? w.c0 : w.c; for (const auto &f : CYMBAL_FIELDS) j.put(f.name, s.*f.at); for (double v : s.bands) l.add(v); j.put("bands", l); } return j;
}
static int typeNamed(const std::string &id, bool drum) { for (int i = 0; i < (drum ? (int)DRUMS : (int)CYMBALS); i++) if (id == (drum ? drumBase(i).id : cymbalBase(i).id)) return i; return -1; }
static bool alike(const Row &a, const Row &b) {                      /* the same sound but for how hard it is hit */
  if (a.kind != b.kind || a.type() != b.type()) return false;
  if (a.kind == PIECE_OBJECT) { for (const auto &f : OBJECT_FIELDS) if (f.at != &ObjectSound::force && a.o.*f.at != b.o.*f.at) return false; return std::equal(a.o.levels, a.o.levels + OBJECT_KEYS, b.o.levels); }
  if (a.drum) { for (const auto &f : DRUM_FIELDS) if (f.at != &DrumSound::force && a.d.*f.at != b.d.*f.at) return false; return std::equal(a.d.levels, a.d.levels + KEYS, b.d.levels); }
  for (const auto &f : CYMBAL_FIELDS) if (f.at != &CymbalSound::force && a.c.*f.at != b.c.*f.at) return false; return std::equal(a.c.bands, a.c.bands + OCTAVES, b.c.bands);
}
static void readRoom(const Json &j, Settings &S) {
  S.room = j["room"].in(0, .7, S.room); S.space = j["space"].in(0, 1, S.space); S.walls = j["walls"].in(0, 1, S.walls); S.ceiling = j["ceiling"].in(0, 1, S.ceiling); S.close = j["close"].in(0, 3, S.close); S.over = j["over"].in(0, 3, S.over); S.away = j["away"].in(0, 3, S.away);
  S.overAt[0] = j["overAt"][0].in(.1, 8, S.overAt[0]); S.overAt[1] = j["overAt"][1].in(-2, 18, S.overAt[1]); S.roomAt[0] = j["roomAt"][0].in(.1, 8, S.roomAt[0]); S.roomAt[1] = j["roomAt"][1].in(-2, 18, S.roomAt[1]);
}
int Kit::preset() const { const auto &all = presets(); for (size_t i = 0; i < all.size(); i++) if (all[i].id == kit) return (int)i; return 0; }
bool Kit::load(int i) {
  const auto &all = presets(); if (i < 0 || i >= (int)all.size()) return false; const Preset &p = all[i]; std::vector<Row> list; list.reserve(MOST);
  for (const Json &b : p.json["rows"].list) { const std::string &t = b["t"].str; const int d = typeNamed(t, true), c = typeNamed(t, false); Row w = make(d >= 0 ? PIECE_DRUM : PIECE_CYMBAL, d >= 0 ? d : c); readSound(b["sound"], w, false); w.r = b["r"].num; w.level = b["level"].num; w.note = (int)b["note"].in(0, 127, -1); w.seat = (int)b["seat"].in(0, MOST - 1, -1); w.d0 = w.d; w.c0 = w.c; w.o0 = w.o; w.level0 = w.level; list.push_back(std::move(w)); }
  notes(list); rows = std::move(list); const Settings was = S; S = Settings(); S.ring = was.ring; S.volume = was.volume; S.apart = was.apart; S.pads = was.pads; readRoom(p.json["room"], S); kit = p.id; own = Json(); edited = false; sel = 0; for (size_t k = 0; k < rows.size(); k++) if (rows[k].drum && rows[k].d.type == TOM) { sel = (int)k; break; } return true;
}
bool Kit::restore(const Json &j, bool keep) {
  std::vector<Row> list; list.reserve(MOST);
  for (const Json &b : j["rows"].list) {
    if ((int)list.size() == MOST) break; const Json &s = b["sound"]; const int kind = b["kind"].str == "object" ? PIECE_OBJECT : b["kind"].str == "cymbal" ? PIECE_CYMBAL : PIECE_DRUM; const int t = kind == PIECE_OBJECT ? (s["object"].str == objectBase().id || s["object"].str.empty() ? 0 : -1) : typeNamed(s[kind == PIECE_DRUM ? "drum" : "cymbal"].str, kind == PIECE_DRUM); if (t < 0) continue; Row w = make(kind, t); readSound(s, w, false); w.d0 = w.d; w.c0 = w.c; w.o0 = w.o; if (b["from"]["sound"]) { Row blank = make(kind, t); w.d0 = blank.d; w.c0 = blank.c; w.o0 = blank.o; readSound(b["from"]["sound"], w, true); }
    w.r = b["spot"]["r"].in(0, 1.16, .3); w.a = b["spot"]["a"].in(-10, 10, .7); w.level = b["level"].in(0, 1.5, .9); w.level0 = b["from"]["level"].in(0, 1.5, w.level); w.mute = b["mute"].num != 0; w.note = (int)b["note"].in(0, 127, -1); w.seat = (int)b["seat"].in(0, MOST - 1, -1);
    if (keep) if (const uint64_t ch = (uint64_t)b["ch"].in(0, 1e15, 0)) {      /* the same piece as before: what has already been worked out for it still holds, and it goes on ringing */
      bool taken = false; for (const Row &v : list) taken |= v.ch == ch; Row *was = nullptr; for (Row &v : rows) if (v.ch == ch) was = &v; if (was && (was->kind != kind || was->type() != t)) taken = true;
      if (!taken) { w.ch = ch; next = std::max(next, ch + 1); if (was) { w.model = was->model; if (!was->stale && alike(*was, w)) { w.dm = was->dm; w.cm = was->cm; w.om = was->om; w.stale = false; } w.at = was->at; w.atModel = was->atModel; w.atR = was->atR; w.plate = was->plate; w.plateModel = was->plateModel; w.steps = was->steps; w.stepsFor = was->stepsFor; w.hum = was->hum; w.humLevel = was->humLevel; w.humModel = was->humModel; } }
    }
    list.push_back(std::move(w));
  }
  if (list.empty()) return false; notes(list); rows = std::move(list); readRoom(j["room"].is(Json::THING) ? j["room"] : j, S); S.ring = j["spill"].in(0, 3, j["ring"].in(0, 3, S.ring)); S.volume = j["volume"].in(0, 1, S.volume); S.apart = j["apart"].num != 0; S.pads = j["pads"].num == 1 ? 1 : 2;      /* only a song that has heard a drum kit says 1 for pads. Any other waits for one, and sounds as it did until then: those from before there was such a thing say nothing, and 0.1.3, which had a switch for it, could say 0. a kit saved by itself says room: {...} and spill; a whole state says it all on one level */
  kit = "rock"; for (const Preset &p : presets()) if (p.id == j["kit"].str) kit = p.id; own = j["own"].is(Json::THING) ? j["own"] : Json(); edited = j["edited"].num != 0; sel = (int)j["sel"].in(0, (double)rows.size() - 1, 0); view = j["view"].is(Json::THING) ? j["view"] : view; return true;
}
Json Kit::state() const {
  Json j = Json::thing(), l = Json::array(); const auto two = [](const double *p) { Json a = Json::array(); a.add(p[0]).add(p[1]); return a; };
  j.put("format", "antinode-plugin").put("version", 1).put("space", S.space).put("walls", S.walls).put("ceiling", S.ceiling).put("close", S.close).put("over", S.over).put("away", S.away).put("overAt", two(S.overAt)).put("roomAt", two(S.roomAt)).put("room", S.room).put("ring", S.ring).put("volume", S.volume).put("apart", S.apart).put("pads", S.pads).put("kit", kit).put("own", own).put("edited", edited).put("sel", sel); if (view) j.put("view", view);
  for (const Row &w : rows) { Json o = Json::thing(), spot = Json::thing(), from = Json::thing(); spot.put("r", w.r).put("a", w.a); from.put("sound", writeSound(w, true)).put("level", w.level0); o.put("ch", (double)w.ch).put("kind", w.kindId()).put("sound", writeSound(w, false)).put("spot", spot).put("level", w.level).put("mute", w.mute).put("note", w.note); if (w.seat >= 0) o.put("seat", w.seat); o.put("from", from); l.add(o); } j.put("rows", l); return j;
}

/* ---------- Knobs ---------- */
namespace {
struct Scale { enum { LIN, EXP, POW } kind; double a, b; double to(double x) const { return kind == LIN ? a + (b - a) * x : kind == EXP ? a * std::pow(b / a, x) : a * std::pow(x, b); } double from(double v) const { return kind == LIN ? (v - a) / (b - a) : kind == EXP ? std::log(v / a) / std::log(b / a) : std::pow(std::max(0., v) / a, 1 / b); } };
const Scale FULL{ Scale::LIN, 0, 1 }, MIX{ Scale::POW, 3, 1.585 };
Scale scaleOf(const Row &w, int k) {
  switch (k) {
    case LEVEL: return { Scale::LIN, 0, 1.5 }; case SIZE: return w.kind == PIECE_OBJECT ? Scale{ Scale::EXP, 40, 800 } : Scale{ Scale::EXP, 15, w.drum ? 110. : 61. }; case BODY: return w.kind == PIECE_OBJECT ? Scale{ Scale::EXP, .5, 4 } : w.drum ? Scale{ Scale::EXP, 4, 90 } : Scale{ Scale::EXP, .6, 1.7 };
    case TIGHT: return w.kind == PIECE_OBJECT ? Scale{ Scale::EXP, .25, 2.5 } : w.drum ? Scale{ Scale::EXP, .6, 1.7 } : w.c.type == HAT ? FULL : Scale{ Scale::LIN, 0, 1.8 }; case WIRES: return w.kind == PIECE_OBJECT ? FULL : w.drum ? Scale{ Scale::LIN, 0, .8 } : FULL; case FORCE: return { Scale::LIN, .08, 2 }; case DROP: return { Scale::POW, 2.5, 1.6 }; case DECAY: return { Scale::EXP, .1, 8 }; case LETGO: return { Scale::EXP, .03, w.kind == PIECE_CYMBAL ? 20. : 8. }; case PLACE: case TOWARDS: return { Scale::LIN, 0, spotAt(w.drum, k, 1) }; default: return FULL;
  }
}
const Scale PART{ Scale::LIN, 0, 2 };                                /* the level of a node */
double *partAt(Row &w, int n) { return (w.kind == PIECE_OBJECT ? w.o.levels : w.drum ? w.d.levels : w.c.bands) + n; }
double *padAt(Row &w, int k) {
  switch (k) { case LEVEL: return &w.level; case SIZE: return w.kind == PIECE_OBJECT ? &w.o.size : w.drum ? &w.d.size : &w.c.size; case BODY: return w.kind == PIECE_OBJECT ? &w.o.ratio : w.drum ? &w.d.depth : &w.c.thick; case TIGHT: return w.kind == PIECE_OBJECT ? &w.o.rotate : w.drum ? &w.d.tight : w.c.type == HAT ? &w.c.open : &w.c.bell; case WIRES: return w.kind == PIECE_OBJECT ? &w.o.metal : w.drum ? &w.d.snares : &w.c.rivets; case DAMP: return w.kind == PIECE_OBJECT ? &w.o.muffle : w.drum ? &w.d.muffle : &w.c.tape; case FORCE: return w.kind == PIECE_OBJECT ? &w.o.force : w.drum ? &w.d.force : &w.c.force; case DROP: return w.kind == PIECE_OBJECT ? &w.o.glide : w.drum ? &w.d.glide : &w.c.bloom; case DECAY: return w.kind == PIECE_OBJECT ? &w.o.decay : w.drum ? &w.d.decay : &w.c.decay; case LETGO: return w.kind == PIECE_OBJECT ? &w.o.release : w.drum ? &w.d.release : &w.c.release; case PLACE: return &w.r; case TOWARDS: return &w.a; default: return nullptr; }
}
Scale scaleOf(const Settings &S, int k) {
  const House R = houseOf(S.space, S.walls, S.ceiling); switch (k) { case REVERB: return { Scale::LIN, 0, .7 }; case SPILL: case CLOSE: case OVERHEADS: case ROOM: return MIX; case OVER_DISTANCE: case ROOM_DISTANCE: return { Scale::LIN, R.y0 + .2, R.y0 + .2 + R.d - .4 }; case OVER_SPREAD: case ROOM_SPREAD: return { Scale::LIN, .1, .1 + R.w / 2 - .3 }; default: return FULL; }
}
double *at(Settings &S, int k) { switch (k) { case VOLUME: return &S.volume; case REVERB: return &S.room; case SPILL: return &S.ring; case CLOSE: return &S.close; case OVERHEADS: return &S.over; case ROOM: return &S.away; case SPACE: return &S.space; case WALLS: return &S.walls; case CEILING: return &S.ceiling; case OVER_DISTANCE: return &S.overAt[1]; case OVER_SPREAD: return &S.overAt[0]; case ROOM_DISTANCE: return &S.roomAt[1]; case ROOM_SPREAD: return &S.roomAt[0]; default: return nullptr; } }
}
bool Kit::has(int k) const { if (k >= 0 && k < GLOBALS) return true; const int i = padOf(k); return i >= 0 && i < (int)rows.size() && (!isNode(k) || rows[i].kind != PIECE_CYMBAL || (k - NODE) % PAD_STEP < OCTAVES); }
double Kit::toValue(int k, double x) const { x = clamp(x, 0, 1); if (!has(k)) return 0; if (k < GLOBALS) return scaleOf(S, k).to(x); if (isNode(k)) return PART.to(x); const int n = (k - PAD) % PAD_STEP; return n == MUTE ? x >= .5 : scaleOf(rows[(k - PAD) / PAD_STEP], n).to(x); }
double Kit::toTurn(int k, double v) const { if (!has(k)) return 0; if (k < GLOBALS) return clamp(scaleOf(S, k).from(v), 0, 1); if (isNode(k)) return clamp(PART.from(v), 0, 1); const int n = (k - PAD) % PAD_STEP; if (n == TOWARDS && (v < 0 || v > TAU)) v -= TAU * std::floor(v / TAU); return n == MUTE ? v != 0 : clamp(scaleOf(rows[(k - PAD) / PAD_STEP], n).from(v), 0, 1); }
double Kit::get(int k) const {
  if (!has(k)) return 0; if (k < GLOBALS) { const House R = house(); const double v = *at(const_cast<Settings &>(S), k); return k == OVER_SPREAD || k == ROOM_SPREAD ? clamp(v, .1, R.w / 2 - .2) : k == OVER_DISTANCE || k == ROOM_DISTANCE ? clamp(v, R.y0 + .2, R.y1 - .2) : v; }
  Row &w = const_cast<Row &>(rows[padOf(k)]); if (isNode(k)) return *partAt(w, (k - NODE) % PAD_STEP); const int n = (k - PAD) % PAD_STEP; return n == MUTE ? w.mute : *padAt(w, n);
}
void Kit::set(int k, double v) {
  if (!has(k) || !std::isfinite(v)) return; if (k < GLOBALS) { *at(S, k) = v; if (k != VOLUME) edited = true; return; }
  if (isNode(k)) { setPart(padOf(k), (k - NODE) % PAD_STEP, v); return; } Row &w = rows[padOf(k)]; const int n = (k - PAD) % PAD_STEP; if (isSpot(k)) { *padAt(w, n) = v; return; }      /* where it is hit is no change to the kit, here or in the window */
  edited = true; if (n == MUTE) { w.mute = v != 0; return; } double *p = padAt(w, n); if (*p == v) return; *p = v; if (n != LEVEL && n != FORCE) w.stale = true;
}
void Kit::setPart(int i, int k, double v) { if (i < 0 || i >= (int)rows.size() || k < 0 || !std::isfinite(v)) return; Row &w = rows[i]; if (w.kind == PIECE_OBJECT ? k < OBJECT_KEYS : w.drum ? k < KEYS : k < OCTAVES) { *partAt(w, k) = clamp(v, 0, 8); w.stale = edited = true; } }
std::string Kit::rowName(int i) const { if (i < 0 || i >= (int)rows.size()) return ""; const Row &w = rows[i]; return w.kind == PIECE_OBJECT ? objectBase().name : w.kind == PIECE_CYMBAL && w.c.type == HAT ? w.c.open < .15 ? "Closed hat" : w.c.open < .6 ? "Half-open hat" : "Open hat" : w.drum ? drumBase(w.d.type).name : cymbalBase(w.c.type).name; }
std::string Kit::name(int k) const {
  static const char *const WHOLE[] = { "Volume", "Reverb", "Spill", "Close mics", "Overheads", "Room mics", "Room size", "Walls", "Ceiling", "Overheads distance", "Overheads spread", "Room mics distance", "Room mics spread" }; if (k >= 0 && k < GLOBALS) return WHOLE[k]; const int i = padOf(k); if (i < 0) return ""; const std::string number = std::to_string(i + 1);
  static const char *const OCTAVE[OCTAVES] = { "160-320 Hz", "320-640 Hz", "640-1300 Hz", "1.3-2.5 kHz", "2.5-5 kHz", "5-10 kHz", "10-20 kHz" }; if (isNode(k)) { const int n = (k - NODE) % PAD_STEP; const bool here = has(k); return (here ? number + " " + rowName(i) : "Pad " + number) + " " + (here && rows[i].kind == PIECE_CYMBAL ? OCTAVE[n] : "node " + std::to_string(n + 1)); }
  static const char *const PADS[3][PAD_ALL] = { { "level", "size", "depth", "tension", "wires", "damp", "force", "drop", "decay", "release", "mute", "hit position", "hit direction" }, { "level", "size", "weight", "bell", "rivets", "tape", "force", "bloom", "decay", "release", "mute", "hit position", "hit direction" }, { "level", "pitch", "ratio", "rotate", "metal", "damp", "force", "drop", "decay", "release", "mute", "hit position", "hit direction" } }; const int n = (k - PAD) % PAD_STEP; if (i >= (int)rows.size()) return "Pad " + number + " " + PADS[0][n];
  const Row &w = rows[i]; return number + " " + rowName(i) + " " + (n == TIGHT && w.kind == PIECE_CYMBAL && w.c.type == HAT ? "openness" : PADS[w.kind][n]);
}
std::string Kit::words(int k, double v) const {
  char b[40]; const auto pct = [&](double x) { snprintf(b, sizeof b, "%d%%", (int)roundUp(x * 100)); return std::string(b); }; const auto secs = [&](double x) { if (x < .0005) return std::string("none"); if (x < 1) snprintf(b, sizeof b, "%d ms", (int)roundUp(x * 1000)); else { const int t = (int)roundUp(x * 10 + 1e-6); snprintf(b, sizeof b, "%d.%d s", t / 10, t % 10); } return std::string(b); }; const auto one = [&](double x, const char *unit) { const int t = (int)roundUp(std::fabs(x) * 10 + 1e-6); snprintf(b, sizeof b, "%d.%d%s", t / 10, t % 10, unit); return std::string(b); };
  if (!has(k)) return "–"; if (k < GLOBALS) switch (k) { case VOLUME: return pct(v); case REVERB: return v < .002 ? "off" : pct(v / .7); case SPILL: return v < .005 ? "off" : pct(std::pow(v / 3, 1 / 1.585)); case CLOSE: case OVERHEADS: case ROOM: return v < .005 ? "off" : pct(v); case SPACE: { const House R = houseOf(v, S.walls, S.ceiling); const std::string w = one(R.w, " × "); return w + one(R.d, " m"); } case WALLS: return v < .12 ? "curtains" : v < .36 ? "soft" : v < .64 ? "panels" : v < .88 ? "hard" : "bare brick"; case CEILING: return one(houseOf(S.space, S.walls, v).h, " m"); case OVER_DISTANCE: case ROOM_DISTANCE: return one(v, v < -.05 ? " m behind" : " m in front"); default: return one(2 * v, " m apart"); }
  if (isNode(k)) return v < .005 ? "off" : pct(v); const Row &w = rows[padOf(k)]; switch ((k - PAD) % PAD_STEP) {
    case SIZE: return w.kind == PIECE_OBJECT ? one(v, " Hz") : one(v, " cm"); case BODY: return w.kind == PIECE_OBJECT ? one(v, "") : w.drum ? (snprintf(b, sizeof b, "%d cm", (int)roundUp(v)), std::string(b)) : pct(v); case TIGHT: return w.kind == PIECE_OBJECT ? one(v, "") : w.drum ? pct(v) : w.c.type == HAT ? v < .02 ? "closed" : v > .98 ? "open" : pct(v) : v < .02 ? "none" : pct(v); case WIRES: return w.kind == PIECE_OBJECT ? (v < .005 ? "none" : pct(v)) : v < .005 ? w.drum ? "off" : "none" : pct(w.drum ? v / .8 : v); case DAMP: return w.kind == PIECE_CYMBAL && v < .005 ? "none" : pct(v);
    case DECAY: { if (w.kind == PIECE_OBJECT) { const auto om = w.om && !w.stale ? w.om : buildObject(w.o); return secs(6.91 / (om->main.alpha / v)); } const auto dm = !w.drum || (w.dm && !w.stale) ? w.dm : buildDrum(w.d); const auto cm = w.drum || (w.cm && !w.stale) ? w.cm : buildCymbal(w.c); return secs(6.91 / ((w.drum ? dm->modes[dm->main].alpha : cm->ring * cm->p.decay) / v)); } case LETGO: return w.kind == PIECE_CYMBAL && v > 19.5 ? "rings on" : secs(v); case MUTE: return v ? "on" : "off"; case PLACE: return w.kind == PIECE_CYMBAL ? pct(v) + (v < CUP * w.c.bell ? " (bell)" : v > .96 ? " (edge)" : "") : w.drum && v > 1 ? "rim" : pct(v); case TOWARDS: snprintf(b, sizeof b, "%d°", (int)roundUp(v / TAU * 360)); return b; default: return pct(v);
  }
}

/* ---------- For the sound ---------- */
std::shared_ptr<Shot> Kit::shot(const Filters &F) {
  auto made = std::make_shared<Shot>(); Shot &o = *made; const House R = house(); Spot mics[4]; const double wide = R.w / 2 - .2; double over[2] = { clamp(S.overAt[0], .1, wide), S.overAt[1] }, far[2] = { clamp(S.roomAt[0], .1, wide), S.roomAt[1] }; micsIn(R, over, far, mics);
  o.ring = S.ring; o.volume = S.volume; o.apart = S.apart; const std::vector<int> own = outs(); o.faders = fadersOf(S.close, S.over, S.away, S.room * 7.6);
  for (Row &w : rows) if (w.stale) { if (w.kind == PIECE_OBJECT) w.om = buildObject(w.o); else if (w.drum) w.dm = buildDrum(w.d); else w.cm = buildCymbal(w.c); w.model = ++models; w.stale = false; }
  /* Which rows are the very same drum: they share a seat and a hum. */
  const auto twins = [](const Row &a, const Row &b) { return a.drum && b.drum && alike(a, b); }; std::vector<int> first(rows.size(), -1); for (size_t i = 0; i < rows.size(); i++) for (size_t k = 0; k <= i && first[i] < 0; k++) if (k == i || twins(rows[k], rows[i]) || (rows[i].kind == PIECE_CYMBAL && rows[k].kind == PIECE_CYMBAL && rows[i].c.type == HAT && rows[k].c.type == HAT)) first[i] = (int)k;
  std::map<std::pair<bool, int>, int> many; std::vector<Spot> seat(rows.size()); o.rows.reserve(rows.size());
  for (size_t i = 0; i < rows.size(); i++) {
    Row &w = rows[i]; Seen q; const Spot home = w.kind == PIECE_OBJECT ? OBJECT_AT : w.drum ? DRUM_AT[w.d.type] : CYMBAL_AT[w.c.type];
    if (first[i] == (int)i) { const auto key = std::make_pair(w.kind == PIECE_DRUM, w.kind * 16 + w.type()); const int k = many.count(key) ? ++many[key] : (many[key] = 0); Spot s = home; if (k) s.x = clamp(home.x + k * (w.drum ? .4 : .9) * (home.x > .5 && w.kind == PIECE_CYMBAL ? -1 : 1), R.x0 + .15, R.x1 - .15); seat[i] = s; } else seat[i] = seat[first[i]];
    q.ch = w.ch; q.model = w.model; q.drum = w.drum; q.kind = w.kind; q.mute = w.mute; q.type = w.type(); q.note = w.note; q.out = own[i]; q.r = w.r; q.a = w.a; q.level = w.level; q.dm = w.drum ? w.dm : nullptr; q.cm = w.kind == PIECE_CYMBAL ? w.cm : nullptr; q.om = w.kind == PIECE_OBJECT ? w.om : nullptr;
    if (w.kind == PIECE_OBJECT) { q.force = w.o.force; q.decay = w.o.decay; q.release = w.o.release; } else if (w.drum) { q.force = w.d.force; q.decay = w.d.decay; q.release = w.d.release; } else { q.force = w.c.force; q.decay = w.c.decay; q.release = w.c.release; q.open = w.c.open; }
    const bool skin = w.kind != PIECE_CYMBAL; pathsFrom(R, mics, seat[i], skin, q.paths); const double turn = (1 + sideOf(skin, w.type(), seat[i].x)) * PI / 4; q.left = SQRT2 * std::cos(turn); q.right = SQRT2 * std::sin(turn); q.near = skin ? 1 : CYMBAL_SPILL[w.c.type]; q.carry = w.kind == PIECE_OBJECT ? .5 : w.drum ? DRUM_CARRY[w.d.type] : CYMBAL_CARRY[w.c.type]; q.air = w.drum ? DRUM_AIR[w.d.type] : 1; q.blend = skin ? 0 : CYMBAL_BLEND[w.c.type];
    if (w.kind != PIECE_OBJECT && (!w.at || w.atR != w.r || (!w.drum && w.atModel != w.model))) { auto s = std::make_shared<Sitting>(); if (w.drum) placeOn(w.r, s->drum); else placeOn(w.r, *w.cm, s->cymbal); w.at = s; w.atR = w.r; w.atModel = w.model; } q.at = w.at;
    if (w.kind == PIECE_CYMBAL) { if (!w.plate || w.plateModel != w.model) { w.plate = std::make_shared<std::vector<double>>(packPlate(F, *w.cm, w.level, w.c.release)); w.plateModel = w.model; } q.plate = w.plate; }
    else if (w.drum) {
      int k = 0; for (; k < (int)o.keys.size(); k++) if (first[o.keys[k]] == first[i]) break; if (k == (int)o.keys.size()) o.keys.push_back((int)i); else if (rows[o.keys[k]].mute && !w.mute) o.keys[k] = (int)i; q.key = k;
      if (!w.hum || w.humModel != w.model || w.humLevel != w.level) { auto h = std::make_shared<Humming>(); static std::atomic<uint32_t> count{ 0 }; h->id = ++count; const double quick = std::max(0., 6.91 / w.d.release - 6.91 / 6); h->list = w.dm->answers; for (Answer &y : h->list) y.alpha = y.alpha / w.d.decay + quick; for (int c = 0; c < 6; c++) for (const Answer &y : h->list) h->box.push_back(c == 0 ? y.f : c == 1 ? y.alpha : (c == 2 ? y.L : c == 3 ? y.R : c == 4 ? y.up : y.round) * w.level); w.hum = h; w.humModel = w.model; w.humLevel = w.level; } q.hum = w.hum;
    }
    o.rows.push_back(std::move(q));
  }
  for (int n = 0; n < 128; n++) o.stand[n] = (signed char)standIn(n);
  o.pads = S.pads; if (S.pads == 1) pads(F, o); return made;
}
/* What an electronic kit needs besides. Its notes are the ones Roland's, EFNOTE's and most others leave the factory with: 40 and 37 are the rim of the snare, struck with the skin and by itself; 50, 47, 58 and 39 the rims of the toms at 48, 45, 43 and 41; 55 and 52 the edges of the crashes at 49 and 57, 54 and 56 their bells; 59 and 53 the edge and the bell of the ride; 22 and 26 the edge of the hi-hat; 44 its foot, and on some 21 a foot that lets go at once and 23 a hi-hat half open.
   A piece that has such a note as its own keeps it, except that a crash comes before a splash or a china: nearly every stroke on a crash is on its edge. In a kit of other drums the smallest is the snare, the biggest the bass drum and the toms are between, so that no drum pad is silent. */
void Kit::pads(const Filters &F, Shot &o) {
  const auto seek = [&](std::initializer_list<int> notes, bool drum, std::initializer_list<int> types) { for (int n : notes) for (size_t i = 0; i < rows.size(); i++) if (rows[i].note == n && rows[i].kind == (drum ? PIECE_DRUM : PIECE_CYMBAL)) for (int t : types) if (rows[i].type() == t) return (int)i; return -1; };
  const auto owned = [&](int n) { for (const Row &w : rows) if (w.note == n) return true; return false; }; const auto lead = [&](int n, int row, Way way) { if (row >= 0 && !owned(n)) { o.lead[n].row = (signed char)row; o.lead[n].way = way; } };
  std::vector<int> others; for (size_t i = 0; i < rows.size(); i++) if (rows[i].drum && rows[i].d.type != KICK && rows[i].d.type != SNARE && rows[i].d.type != TOM && rows[i].d.type != FLOOR) others.push_back((int)i); std::stable_sort(others.begin(), others.end(), [&](int a, int b) { return rows[a].d.size < rows[b].d.size; });
  const auto other = [&](int i) { return others.empty() ? -1 : others[std::min(i, (int)others.size() - 1)]; };
  int snare = seek({ 38, 40, 37 }, true, { SNARE }), kick = seek({ 36, 35 }, true, { KICK }), toms[4] = { seek({ 48, 50, 47, 45, 43, 41 }, true, { TOM, FLOOR }), seek({ 45, 47, 43, 41, 48, 50 }, true, { TOM, FLOOR }), seek({ 43, 41, 45, 47, 48, 50 }, true, { TOM, FLOOR }), seek({ 41, 43, 45, 47, 48, 50 }, true, { TOM, FLOOR }) };
  const int from = snare < 0 ? 1 : 0; for (int i = 0; i < 4; i++) if (toms[i] < 0) toms[i] = other(from + i); if (snare < 0) snare = other(0); if (kick < 0) kick = other(99); lead(36, kick, PLAIN); lead(35, kick, PLAIN); lead(38, snare, PLAIN); lead(40, snare, RIMSHOT); lead(37, snare, RIM); static const int HEAD[4] = { 48, 45, 43, 41 }, HOOP[4] = { 50, 47, 58, 39 }; for (int i = 0; i < 4; i++) { lead(HEAD[i], toms[i], PLAIN); lead(HOOP[i], toms[i], RIMSHOT); }
  const int one = seek({ 49, 57, 55, 52 }, false, { CRASH, SPLASH, CHINA }), two = seek({ 57, 52, 55, 49 }, false, { CRASH, SPLASH, CHINA }), ride = seek({ 51, 59, 53 }, false, { RIDE }) >= 0 ? seek({ 51, 59, 53 }, false, { RIDE }) : standIn(51);
  lead(49, one, PLAIN); lead(57, two, PLAIN); lead(55, one, EDGE); lead(52, two, EDGE); lead(54, one, BELL); lead(56, two, BELL); lead(51, ride, PLAIN); lead(59, ride, EDGE); lead(53, ride, BELL);
  for (const auto &q : { std::make_pair(49, 55), std::make_pair(57, 52) }) { const int c = seek({ q.first }, false, { CRASH }), other = seek({ q.second }, false, { SPLASH, CHINA }); if (c >= 0 && other >= 0) { o.lead[q.second].row = (signed char)c; o.lead[q.second].way = EDGE; } }
  /* The pair: the hi-hats on the usual notes, or all of them if none is on one. */
  const auto usual = [](int n) { return n == 42 || n == 44 || n == 46 || n == 22 || n == 26; }; std::vector<int> hats; bool any = false; for (const Row &w : rows) any |= w.kind == PIECE_CYMBAL && w.c.type == HAT && usual(w.note); for (size_t i = 0; i < rows.size(); i++) if (rows[i].kind == PIECE_CYMBAL && rows[i].c.type == HAT && (!any || usual(rows[i].note))) hats.push_back((int)i);
  if (hats.empty()) return; std::stable_sort(hats.begin(), hats.end(), [&](int a, int b) { return rows[a].c.open < rows[b].c.open; });
  const Row &shut = rows[hats.front()], &wide = rows[hats.back()]; const double lo = shut.c.open < .15 ? shut.c.open : 0, hi = std::max(.7, wide.c.open); std::string loud;
  for (int s = 0; s < STEPS; s++) {
    Pair &q = o.pair[s]; q.open = lo + (hi - lo) * s / (STEPS - 1); int a = 0; while (a < (int)hats.size() - 2 && rows[hats[a + 1]].c.open < q.open) a++; const Row &A = rows[hats[a]], &B = rows[hats[std::min(a + 1, (int)hats.size() - 1)]]; const double gap = B.c.open - A.c.open, u = gap > 1e-6 ? clamp((q.open - A.c.open) / gap, 0, 1) : 0;
    const double past = q.open - clamp(q.open, shut.c.open, wide.c.open); q.level = (A.level + (B.level - A.level) * u) * (1 + .2 * past); q.force = A.c.force + (B.c.force - A.c.force) * u; loud += " " + std::to_string(q.level);      /* an open pair is louder than a closed one, as it is in every kit that has both */
    for (int i : hats) if (q.row < 0 || std::fabs(rows[i].c.open - q.open) < std::fabs(rows[q.row].c.open - q.open) - 1e-9) q.row = i;
  }
  for (int i : hats) {
    Row &w = rows[i]; Row k = w; k.c.force = 0; k.c.open = lo; const std::string key = writeSound(k, false).text() + " " + std::to_string(hi) + loud; if (!w.steps || w.stepsFor != key) { w.steps = nullptr; w.stepsFor = key; for (int j : hats) if (j != i && rows[j].steps && rows[j].stepsFor == key) w.steps = rows[j].steps; }
    if (!w.steps) { auto l = std::make_shared<std::vector<Step>>(STEPS); for (int s = 0; s < STEPS; s++) { Step &q = (*l)[s]; k.c.open = o.pair[s].open; k.c.force = w.c.force; q.cm = buildCymbal(k.c); q.plate = std::make_shared<std::vector<double>>(packPlate(F, *q.cm, o.pair[s].level, w.c.release)); q.model = ++models; } w.steps = l; } o.rows[i].steps = w.steps;
  }
  for (int n : { 21, 22, 23, 26, 42, 44, 46 }) { int own = -1; bool other = false; for (size_t i = 0; i < rows.size(); i++) if (rows[i].note == n) { if (rows[i].kind == PIECE_CYMBAL && rows[i].c.type == HAT) own = (int)i; else other = true; } if (other) continue; o.lead[n].row = (signed char)own; o.lead[n].way = n == 21 ? FOOT_SPLASH : n == 23 ? HATS_HALF : n == 44 ? FOOT_DOWN : n == 22 || n == 26 ? HATS_EDGE : HATS; }
  for (int i : hats) if (!usual(rows[i].note) && rows[i].note != 21 && rows[i].note != 23) { o.lead[rows[i].note].row = (signed char)i; o.lead[rows[i].note].way = HATS; }
}
}
