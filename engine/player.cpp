#include "player.h"
#include <cmath>
#include <cstring>
namespace antinode {
Player::Player() { parts.reserve(MOST_PARTS); amps.resize(MOST_MODES); stirs.resize(MOST * 256); there.drum.by.reserve(zeros().size()); there.cymbal.h.reserve(MOST_MODES); std::memset(L, 0, sizeof L); std::memset(R, 0, sizeof R); }
Player::~Player() { delete now; delete coming; delete walls; delete done; }
void Player::begin(double r) {
  rate = r; bank = Bank::make(); Filters f; f.make(r); std::memcpy(bank->box, f.co, sizeof f.co); std::memcpy(bank->box + (NB - COMBED) * 20, f.leak, sizeof f.leak); bank->begin(r); delete now; delete coming; delete walls; delete done; now = nullptr; coming = walls = done = nullptr; lives = downs = opened = 0; quiet = 0; restAfter = (long)(6 * r / 64); started = false; forget(); zeros(); height(2, 0, .5);      /* the tables are made here, not at the first hit */
}
void Player::put(const double *p, int n, int at) { if (n) std::memcpy(bank->box + at, p, n * sizeof(double)); }
Player::Live *Player::find(uint64_t ch) { for (int i = 0; i < lives; i++) if (live[i].ch == ch) return live + i; return nullptr; }
Player::Look Player::look(const Seen &w, int s) const { if (s < 0 || !w.steps) return { w.cm.get(), w.plate.get(), w.model, w.open, w.level }; const Step &q = (*w.steps)[s]; return { q.cm.get(), q.plate.get(), q.model, now->pair[s].open, now->pair[s].level }; }
void Player::sendPlate(Live &v, const Seen &w, int step) { const Look k = look(w, step); put(k.plate->data(), (int)k.plate->size()); bank->plate(v.slot, (int)k.cm->modes.size(), (v.plate && v.type == w.type && v.crowd == k.cm->crowd ? 1 : 0) | (v.plate && v.type == w.type && v.open != k.open ? 2 : 0)); v.open = k.open; v.plate = k.model; v.crowd = k.cm->crowd; v.type = w.type; v.step = w.steps ? step : -1; }
void Player::sendHum(Live &v, const Seen &w) { const int n = (int)w.hum->list.size(); put(w.hum->box.data(), 6 * n); bank->hum(v.slot, n); }

const Shot *Player::wear(const Shot *s) {
  const Shot *old = now; now = s; quiet = 0;
  for (int i = 0; i < lives;) { bool here = false; for (const Seen &w : s->rows) here |= w.ch == live[i].ch; if (here) { i++; continue; } bank->drop(live[i].slot); live[i] = live[--lives]; }
  for (const Seen &w : s->rows) {
    Live *v = find(w.ch); const bool fresh = !v; if (fresh) { const int slot = bank->piece(); if (slot < 0 || lives >= MOST) continue; v = live + lives++; *v = Live{}; v->ch = w.ch; v->slot = slot; v->model = w.model; v->main = w.main(); }
    if (fresh || std::memcmp(v->paths, w.paths, sizeof w.paths)) { std::memcpy(v->paths, w.paths, sizeof w.paths); for (int i = 0; i < PATHS * 4; i++) bank->box[i] = w.paths[i]; bank->place(v->slot, PATHS, w.left, w.right, w.near, w.carry, w.air, w.blend); }
    if (v->out != w.out) bank->way(v->slot, v->out = w.out);
    const bool same = v->main == w.main(); if (v->model != w.model) {      /* a drum glides to its new note. So does a cymbal of a new size or weight, and takes on its new set of sines at the next hit; any other change it takes on at once */
      if (w.drum) bank->tune(v->slot, w.main()); else if (v->main != w.main()) bank->tune(v->slot, w.main()); else if (v->plate) sendPlate(*v, w, v->step); v->model = w.model; v->main = w.main(); if (v->tune != 1) bank->tune(v->slot, w.main() * v->tune);
    }
    if (v->step >= 0 && same && look(w, v->step).model != v->plate) sendPlate(*v, w, v->step);      /* the hi-hat is as it was, but what its pedal does is not */
    loud((int)(&w - s->rows.data()), w.level, true);
  }
  if (!s->pads) forget(); else if (s->pads == 1 && pedal >= 0 && (!old || old->pads != 1)) moved = true;
  if (s->pads && old) for (size_t i = 0; i < s->rows.size(); i++) for (const Seen &q : old->rows) if (q.ch == s->rows[i].ch && (q.r != s->rows[i].r || q.a != s->rows[i].a)) aims[i].seen = said;
  const Faders &f = s->faders; bank->mics(f.close, f.over, f.room, f.tail, f.straight); bank->ring(s->ring); if (!started) { started = true; gain = s->volume * s->volume * 1.5; } return old;
}
const Echo *Player::hang(const Echo *e) { const Echo *old = coming; coming = e; quiet = 0; return old; }
/* A new room's echo waits until the last change of rooms has died down, and is then taken in one block at a time, so that no moment has much to do. */
void Player::build() {
  if (!walls) { if (!coming || bank->fading() || done) return; walls = coming; coming = nullptr; const int n = (int)walls->l.size(); int i = 0; while (i < n - 1 && !walls->l[i] && !walls->r[i]) i++; wallB = bank->room(n, i); wallAt = 0; }
  const int at = wallAt += wallB, n = (int)walls->l.size(); float *to = (float *)bank->box; std::memset(to, 0, 2 * wallB * sizeof(float)); const int k = std::max(0, std::min(wallB, n - at)); if (k) { std::memcpy(to, walls->l.data() + at, k * 4); std::memcpy(to + wallB, walls->r.data() + at, k * 4); } if (!bank->wall()) { done = walls; walls = nullptr; }
}
void Player::onceHit(int row, double force, double level, double decay, double release, double r, double a, double snares, double muffle, double glide, bool place, bool way) { if (row < 0 || row >= MOST) return; once[row] = { true, place, way, force, level, decay, release, r, a, snares, muffle, glide }; }
void Player::loud(int row, double level, bool jump) {
  if (!now || row < 0 || row >= (int)now->rows.size()) return; const Seen &w = now->rows[row]; Live *v = find(w.ch); if (!v) return;
  double heard = level; if (!w.drum && w.steps && pedal >= 0) { const double was = w.level > 1e-12 ? w.level : 1; heard = look(w, pedal).level * level / was; }
  bank->loud(v->slot, heard, jump); v->heard = heard;
}
void Player::clearOnce() { for (auto &q : once) q.on = false; }
int Player::hit(int i, double r, double a, double force, const Sitting *at, bool tell, int step, int foot, double tune) {
  if (!now || i < 0 || i >= (int)now->rows.size()) return 0; const Seen &w = now->rows[i]; const Once &o = once[i]; const double decay = o.on ? o.decay : w.decay, release = o.on ? o.release : w.release, level = o.on ? o.level : w.level; if (o.on) { force = o.force; if (o.place) r = o.r; if (o.way) a = o.a; } force = clamp(force * (.96 + .08 * luck()), .02, std::max(1., force)); if (w.mute) return 0; Live *v = find(w.ch); if (!v) return 0; const int id = next++; quiet = 0; if (!at || (w.drum ? at->drum.by.empty() : at->cymbal.h.size() != w.cm->modes.size())) at = w.at.get();      /* a place worked out for the cymbal as it was a moment ago is no use */
  if (!(tune > 0) || !std::isfinite(tune)) tune = 1; if ((!w.poly || !w.drum) && std::fabs(tune - v->tune) > 1e-12) { bank->tune(v->slot, w.main() * tune); v->tune = tune; }      /* a shared body follows the last note. A polyphonic drum keeps each hit at its own pitch */
  if (w.drum) {
    const Struck h = strike(*w.dm, { r, a, force, (uint32_t)(luck() * 1e9) }, at->drum, parts, o.on ? o.snares : -1, o.on ? o.muffle : -1, o.on ? o.glide : -1); if (tune != 1) for (Part &q : parts) q.f *= tune; const double root = std::sqrt(decay); for (Part &q : parts) q.alpha /= q.kind <= 1 ? decay : root;
    int own = v->slot, stirred[MOST], many[MOST], n = 0;
    if (now->ring > 0) {                                             /* what this hit adds to every other drum's hum */
      const double how = std::min(1., level / .9); for (size_t k = 0; k < now->keys.size(); k++) { const Seen &q = now->rows[now->keys[k]]; Live *u = find(q.ch); if (!u) continue; if ((int)k == w.key) { own = u->slot; continue; } if (q.mute || !(q.level > 0)) continue;
        const uint32_t mark = q.hum->id; if (u->hum != mark) { sendHum(*u, q); u->hum = mark; } const int c = std::min(256, (int)q.hum->list.size()); double *to = stirs.data() + n * 256; answer(*w.dm, parts, *q.dm, q.hum->list, to); for (int y = 0; y < c; y++) to[y] = (float)(to[y] * how); stirred[n] = u->slot; many[n++] = c; }
    }
    bank->hush(own); for (int k = 0; k < n; k++) { put(stirs.data() + k * 256, many[k]); bank->stir(stirred[k], many[k]); } bank->hold(v->slot, h.hold);
    const int c = pack(parts, 1, bank->box); bank->hit(v->slot, v->slot, c, id, 0, release, h.glide, w.main() * tune); loud(i, level, true);
  } else {
    if (!w.steps) step = -1; Look k = look(w, step); if (o.on) k.level = level; if (v->plate != k.model) sendPlate(*v, w, step); loud(i, level, false); Crash h; strike(*k.cm, std::min(r, 1.), a, force, 1 + (uint64_t)(luck() * 2e9), at->cymbal, amps.data(), h, foot > 0);
    if (w.type == HAT && !(step >= 0 && pedal >= 0)) for (const Seen &q : now->rows) if (&q != &w && !q.drum && q.type == HAT && (now->pads != 1 || !q.steps == !w.steps)) if (Live *u = find(q.ch)) if (u->plate) bank->damp(u->slot, 45 * std::pow(1 - k.open, 3));      /* all the hi-hats are one pair of cymbals, so a closed stroke stops an open one. Under a pedal it is the pedal that does */
    const int c = (int)w.cm->modes.size(); put(h.E, NB); put(amps.data(), c, NB); bank->strike(v->slot, c, id, 0, h.keep, k.level); v->firm = foot && step >= 0 && step < 3 ? 5 : 0; v->wait = foot && step == 0 && pedal > 2 ? pedal : -1; if (v->held > 0 || v->firm > 0) hold(*v);      /* a cymbal struck while it is held is cut short too, and a foot holds the pair tighter than it is under a stick */
    if (foot < 2) { double *o = bank->box; for (const Tick &q : h.tap) { *o++ = (float)q.f; *o++ = (float)q.alpha; *o++ = (float)(q.L * k.level); *o++ = (float)(q.R * k.level); *o++ = 0; *o++ = 0; *o++ = 3; } bank->tap(v->slot, TICKS); }
  }
  if (tell) told.put({ w.ch, i, id, (float)force, (float)r, (float)a }); return id;
}
int Player::glow(uint64_t *ch, float *how) {
  if (!now) return 0; const bool any = bank->levels(); int n = 0;
  for (const Seen &w : now->rows) { const Live *v = find(w.ch); ch[n] = w.ch; double q = 0; if (any && v && bank->what[v->slot]) { const float *l = bank->heard + v->slot * NB; if (w.drum) q = (20 * std::log10(l[0] / (v->heard > 0 ? v->heard : 1) + 1e-6) + 64) / 58; else { double s = 0; for (int b = 0; b < NB; b++) s += l[b] * l[b]; q = (10 * std::log10(s + 1e-12) + 62) / 50; } } how[n++] = (float)clamp(q, 0, 1); }
  return n;
}
void Player::letGo(int id) { if (id) bank->release(id, false); }
void Player::aim(int i, int k, double x, uint64_t move) { if (i < 0 || i >= MOST) return; aims[i].x[k - PLACE] = x; aims[i].move[k - PLACE] = move; aims[i].seen = said; }
/* A key always lands on the very spot where the piece is set to be hit, which the host may have changed the moment before. How hard it is played: at 100, where most programs start, just as the force knob says. */
void Player::note(int n, double velocity) {
  if (!now || velocity <= 0 || n < 0 || n > 127) return; const double hard = std::pow(velocity * 1.27, 1.3); if (now->pads == 1 && (now->lead[n].way || now->lead[n].row >= 0)) { pad(n, now->lead[n], hard); return; }
  const auto owns = [](const Seen &w, int m) { return w.low >= 0 && w.high >= w.low ? m >= w.low && m <= w.high : w.note == m; };
  const auto all = [&](int m) { bool any = false; for (size_t i = 0; i < now->rows.size(); i++) if (owns(now->rows[i], m)) { any = true; play((int)i, n, now->rows[i].force * hard, -1, now->rows[i].steps ? pedal : -1); } return any; }; if (!all(n) && now->stand[n] >= 0) all(now->rows[now->stand[n]].note);
}
/* One piece, by note n. r: where, or less than 0 for where it is set to be hit. */
void Player::play(int i, int n, double force, double r, int step, int foot, bool tell) {
  const Seen &w = now->rows[i]; const Aim &q = aims[i]; const double a = q.move[1] > w.moves[1] ? spotAt(w.drum, TOWARDS, q.x[1]) : w.a; if (r < 0) r = spotOf(i, setAt(i)); const bool moved = r != w.r; if (moved && !w.mute) { if (w.drum) placeOn(r, there.drum); else placeOn(r, *w.cm, there.cymbal); }
  const double tune = w.low >= 0 && w.high >= w.low && n != w.note ? std::pow(2., (n - w.note) / 12.) : 1; const int id = hit(i, r, a, clamp(force, .02, 2), moved ? &there : nullptr, tell, step, foot, tune); if (!id) return; if (downs == 64) { bank->release(down[0].id, false); std::memmove(down, down + 1, 63 * sizeof(Down)); downs--; } down[downs++] = { id, n, 0, false };
}

/* ---------- An electronic drum kit ---------- */
void Player::forget() { pedal = -1; moved = false; stamp = 0; for (auto &s : spot) s.said = 0; for (int i = 0; i < lives; i++) if (live[i].held > 0 || live[i].firm > 0) { live[i].held = live[i].firm = 0; hold(live[i]); } }
double Player::setAt(int i) const { const Seen &w = now->rows[i]; const Aim &q = aims[i]; return q.move[0] > w.moves[0] ? spotAt(w.drum, PLACE, q.x[0]) : w.r; }
/* From where a drum is set to be hit to an inch from its rim, and on a ride from just past the bell to just before the edge. What is beyond has notes of its own, and is out of reach of what listens for the place. Most strokes on a drum come with a 0, also from kits that cannot tell where they land, and those are to sound as the drum is set. */
double Player::spotOf(int i, double set) const {
  if (now->pads != 1) return set; const Seen &w = now->rows[i]; const int g = w.drum ? w.type == SNARE ? 0 : w.type == TOM || w.type == FLOOR ? 2 : -1 : w.type == RIDE ? 1 : -1; if (g < 0 || !spot[g].said || spot[g].said <= aims[i].seen) return set;
  const double x = clamp(spot[g].x, 0, 1); if (w.drum) return set + std::max(0., .87 - set) * x; const double from = CUP * w.cm->p.bell + .06; return from + (.86 - from) * x;
}
void Player::pad(int n, const Lead &to, double hard) {
  int row = to.row, step = pedal; if (to.way < HATS) {
    const Seen &w = now->rows[row]; const double force = w.force * hard; step = w.steps ? pedal : -1; switch (to.way) {
      case RIMSHOT: play(row, n, .6 * force, 1.05, step, false, false); play(row, n, force, setAt(row) > 1 ? .3 : setAt(row), step); break;      /* the stick lands on the skin and the rim at once. The rim gets as much of it as makes the crack stand out over the body of the drum as it does in recordings of two snares hit both ways. What kits say of the place then is how deep the stick lies across the rim, which is left out */
      case RIM: play(row, n, .5 * force, 1.05, step); break; case EDGE: play(row, n, force, .98, step); break; case BELL: play(row, n, force, .5 * CUP * std::max(.4, w.drum ? 1 : w.cm->p.bell), step); break; default: play(row, n, force, -1, step);
    } return;
  }
  /* Until the pedal is heard from, the note alone says how far open the hi-hat is. After that, only the pedal does, but for the foot: its note comes when the cymbals meet, and most kits only say a twentieth of a second later that the pedal is down. */
  if (to.way == FOOT_SPLASH) step = STEPS - 1; else if (to.way == FOOT_DOWN) step = 0; else if (pedal < 0 && to.way == HATS_HALF) step = STEPS / 2; else if (pedal < 0 && row < 0) step = n == 46 || n == 26 ? STEPS - 1 : 0; if (step >= 0) row = now->pair[step].row; if (row < 0) return;
  const bool foot = to.way >= FOOT_DOWN; if (to.way == FOOT_DOWN) stamp = now->pair[STEPS - 1].force * hard; play(row, n, (step >= 0 ? now->pair[step].force : now->rows[row].force) * hard, foot ? .97 : to.way == HATS_EDGE ? .98 : -1, step, foot);
}
void Player::control(int k, double x) {
  if (!now || !now->pads || !(x >= 0)) return; if (k >= SNARE_SPOT && k <= TOM_SPOT) { spot[k - SNARE_SPOT].x = x; spot[k - SNARE_SPOT].said = ++said; return; } if (k != PEDAL || (pedal < 0 && x <= 0)) return;      /* some hosts set every controller to nothing now and then, which does not mean that there is a pedal */
  const int s = (int)std::lround((1 - std::min(1., x * 127 / 90)) * (STEPS - 1)); if (s < 3) for (int i = 0; i < lives; i++) live[i].wait = -1; const int was = pedal; if (s != pedal) { pedal = s; moved = true; } if (s < 3 && was >= 3) shutAt = clock;      /* 90 is where the cymbals meet. Some pedals go no further, and others go on to 127 for a foot that presses harder */
  if (s >= STEPS / 2 && was >= 0 && was < STEPS / 2 && stamp > 0) { const double shut = (clock - shutAt) * 64000. / rate, left = clamp((90 - shut) / 50, 0, 1); const double hard = stamp * left; stamp = 0; if (left > 0 && now->pads == 1 && now->pair[s].row >= 0) play(now->pair[s].row, 44, hard, .97, s, 2, false); }      /* a foot that lets go at once: the two cymbals ring from having met. In a thousand recordings of real playing there is a group of strokes where the pedal is up again after 40 to 60 ms, which looks like a splash. Where the foot keeps time it stays down for 80 or more */
}
/* What still rings follows the pedal. */
void Player::follow() {
  moved = false; sinceMoved = 0; if (!now || now->pads != 1 || pedal < 0) return; for (const Seen &w : now->rows) if (w.steps) if (Live *v = find(w.ch)) if (v->plate && v->step != pedal && v->main == w.main() && (v->wait < 0 || pedal > v->wait + 1)) { v->wait = -1; const bool shut = pedal < 3, was = v->step >= 0 ? v->step < 3 : v->open < .1; sendPlate(*v, w, pedal); if (shut != was) { v->firm = shut ? 18 : 0; hold(*v); } }      /* two cymbals that meet while they ring stop each other sooner than a stroke on a closed pair dies away: 20 dB in a twentieth of a second, as recorded */
}
void Player::grab(int n, double x) {
  if (!now || now->pads != 1 || n < 0 || n > 127) return; const double how = 40 * clamp(x, 0, 1); const auto on = [&](const Seen &w) { if (w.drum) return; Live *v = find(w.ch); if (v && v->held != how) { v->held = how; hold(*v); } }; const Lead &to = now->lead[n];
  if (to.way >= HATS) { for (const Seen &w : now->rows) if (w.steps) on(w); } else if (to.row >= 0) on(now->rows[to.row]); else for (const Seen &w : now->rows) if (w.low >= 0 && w.high >= w.low ? n >= w.low && n <= w.high : w.note == n) on(w);
}
void Player::noteOff(int n) { for (int i = 0; i < downs; i++) if (down[i].note == n) down[i].off = true; }
void Player::silence() { bank->silence(); downs = 0; for (int i = 0; i < lives; i++) live[i].held = live[i].firm = 0; }
void Player::step() {
  clock++; if (coming || walls) build(); if (sinceMoved < 1000) sinceMoved++; if (moved && sinceMoved >= 3) follow();
  const int least = (int)(.09 * rate / 64); int k = 0; for (int i = 0; i < downs; i++) { Down &q = down[i]; q.blocks++; if (q.off && q.blocks >= least) bank->release(q.id, false); else down[k++] = q; } downs = k;      /* even the shortest note is held for a moment, as a tap on a pad is */
  bank->step(); float top = 0; const float *l = bank->outL, *r = bank->outR;
  if (!master) { std::memcpy(L, l, sizeof L); std::memcpy(R, r, sizeof R); return; }
  /* The volume, sliding to where it is wanted, then a limit: everything below 0.92 is left alone and the rest is rounded off. */
  const double to = now ? now->volume * now->volume * 1.5 : 0, g1 = to + (gain - to) * std::exp(-64 / (.01 * rate)), d = (g1 - gain) / 64; const auto cap = [](float x) { const float a = std::fabs(x); return a < .92f ? x : (x < 0 ? -1 : 1) * (a > 2.5f ? .99f : .92f + .07f * std::tanh((a - .92f) / .07f)); };
  for (int i = 0; i < 64; i++) { const float g = (float)(gain + d * i); L[i] = cap(l[i] * g); R[i] = cap(r[i] * g); top = std::max(top, std::max(std::fabs(l[i]), std::fabs(r[i]))); }
  if (const int some = bank->sounding()) for (int o = 0; o < OUTS; o++) if (some >> o & 1) for (int side = 0; side < 2; side++) { float *x = bank->own + (2 * o + side) * 64; for (int i = 0; i < 64; i++) { top = std::max(top, std::fabs(x[i])); x[i] *= (float)(gain + d * i); } }      /* the volume is the only thing they share with the mix. The limit is for the mix alone */
  gain = g1; quiet = top > 0 || coming || walls ? 0 : quiet + 1;
}
}
