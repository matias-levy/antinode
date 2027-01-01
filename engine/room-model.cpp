#include "room-model.h"
#include "drum-model.h"
#include <vector>
namespace antinode {
const Spot DRUM_AT[] = { { 0, 0, .65 }, { .1, .45, .8 }, { .62, .05, .6 }, { .32, .42, .3 }, { -.3, .95, .8 }, { -.75, .1, .75 }, { -.6, .5, 1 } }, CYMBAL_AT[] = { { -.42, .22, .95 }, { -.32, .85, 1.35 }, { .85, .62, 1.1 }, { .2, .9, 1.3 }, { 1.05, .15, 1.35 } }, OBJECT_AT = { .55, .55, .85 };
const double DRUM_CARRY[] = { 1, .58, .4, .17, .6, .6, .6 }, DRUM_AIR[] = { .596, 2.51, 2, 5.01, 1, 1, 1 }, CYMBAL_CARRY[] = { .409, .257, .359, .297, .399 }, CYMBAL_SPILL[] = { .5, .2, .4, .2, .2 }, CYMBAL_BLEND[] = { .38, .12, .42, .12, .12 };
namespace {
constexpr double C0 = 343, LOW = 2.1, LONG = 1.35, SHARE = .36;
const double SOFT[] = { .2, .3, .5, .66, .72, .75, .75, .75, .75 }, USUAL[] = { .095, .11, .157, .25, .28, .29, .29, .29, .29 }, HARD[] = { .06, .06, .07, .08, .085, .09, .09, .1, .1 }, AIR[] = { 0, 0, .0003, .0006, .001, .002, .006, .02, .05 }, EDGES[] = { 120, 350, 1000, 3000, 7000 };
}
House houseOf(double size, double walls, double ceiling) {
  House R; const double w = R.w = 2.9 * std::pow(16 / 2.9, size), d = R.d = w * 1.17, usual = 2.25 * std::pow(7 / 2.25, std::max(0., size * 1.12 - .12)), h = R.h = ceiling < .5 ? LOW * std::pow(usual / LOW, ceiling * 2) : usual * std::pow(2.5, ceiling * 2 - 1), back = std::min(1.7, d * .3);
  R.V = w * d * h; R.S = 2 * (w * d + w * h + d * h); for (int i = 0; i < 9; i++) { const double a = R.soak[i] = walls < .5 ? SOFT[i] * std::pow(USUAL[i] / SOFT[i], walls * 2) : USUAL[i] * std::pow(HARD[i] / USUAL[i], walls * 2 - 1); R.t60[i] = LONG * .161 * R.V / (-R.S * std::log(1 - a) + 4 * AIR[i] * R.V); }
  R.x0 = MIDDLE - w / 2; R.x1 = MIDDLE + w / 2; R.y0 = -back; R.y1 = d - back; R.ring = (R.t60[3] + R.t60[4]) / 2; R.bounce = std::sqrt(1 - (R.soak[3] + R.soak[4] + R.soak[5]) / 3); return R;
}
void micsIn(const House &R, const double over[2], const double far[2], Spot o[4]) {
  const double z[2] = { std::min(1.85, R.h - .2), std::min(1.5, R.h - .5) }; for (int i = 0; i < 4; i++) { const double *p = i < 2 ? over : far; o[i] = { clamp(MIDDLE + (i & 1 ? 1 : -1) * p[0], R.x0 + .2, R.x1 - .2), clamp(p[1], R.y0 + .2, R.y1 - .2), z[i >> 1] }; }
}
void pathsFrom(const House &R, const Spot mics[4], const Spot &at, bool drum, float *o) {
  const double x = at.x, y = at.y, z = at.z, from[7][4] = { { x, y, z, 1 }, { 2 * R.x0 - x, y, z, R.bounce }, { 2 * R.x1 - x, y, z, R.bounce }, { x, 2 * R.y0 - y, z, R.bounce }, { x, 2 * R.y1 - y, z, R.bounce }, { x, y, -z, R.bounce }, { x, y, 2 * R.h - z, R.bounce } };
  for (int i = 0; i < 4; i++) for (int k = 0; k < 7; k++) {
    const double dx = mics[i].x - from[k][0], dy = mics[i].y - from[k][1], dz = mics[i].z - from[k][2], r = std::max(.35, std::sqrt(dx * dx + dy * dy + dz * dz)), aim = i < 2 ? .5 + .5 * dz / r : 1;
    *o++ = drum ? (k || i > 1 ? 1 : 0) : i & 1; *o++ = drum || k || i > 1 ? i : 4 + i; *o++ = (float)(r / C0); *o++ = (float)(from[k][3] * aim / r);
  }
}
static void steep(const std::vector<float> &x, double f, double rate, std::vector<float> &y, int from) {
  const double w = std::tan(PI * f / rate), k = 1 / (1 + SQRT2 * w + w * w), b = w * w * k, a1 = 2 * (w * w - 1) * k, a2 = (1 - SQRT2 * w + w * w) * k; double z1 = 0, z2 = 0, z3 = 0, z4 = 0;
  for (size_t i = from; i < y.size(); i++) { const double v = b * x[i], o = v + z1, u = b * o, q = u + z3; z1 = v + v - a1 * o + z2; z2 = v - a2 * o; z3 = u + u - a1 * q + z4; z4 = u - a2 * q; y[i] = (float)q; }
}
bool tailOf(const House &R, double rate, std::vector<float> &L, std::vector<float> &Rt, const std::atomic<bool> *stop) {
  static const int PICK[6][3] = { { 0, 1, -1 }, { 2, -1, -1 }, { 3, 4, -1 }, { 5, -1, -1 }, { 6, -1, -1 }, { 7, 8, -1 } }; double T[6], longest = 0; for (int b = 0; b < 6; b++) { double s = 0; int c = 0; for (int i : PICK[b]) if (i >= 0) { s += R.t60[i]; c++; } T[b] = s / c; if (b) longest = std::max(longest, T[b]); }
  const double sec = clamp(longest * .95, .15, 4), first = std::cbrt(7 * 3 * R.V / (4 * PI)) / C0, many = 4 * PI * (C0 * C0 * C0) / R.V / rate, full = rate / std::sqrt(many), even = std::sqrt(many) / C0 * 1.2247; const int n = (int)std::ceil(sec * rate), i0 = std::min(n - 1, (int)roundUp(first * rate)); std::vector<float> rest(n), part(n);
  for (int c = 0; c < 2; c++) {
    Luck r(77 + c * 1013); std::vector<float> &sum = c ? Rt : L; sum.assign(n, 0); std::fill(rest.begin(), rest.end(), 0.f);
    for (int i = i0; i < n; i++) {
      if (i >= full) { const double a = r(), b = r(), d = r(), e = r(); rest[i] = (float)(even * (a + b - d - e)); continue; }
      const double t = i / rate, far = 1 / (C0 * t); rest[i] = r() < many * t * t ? (float)(r() < .5 ? -far : far) : 0;
    }
    for (int b = 0; b < 6; b++) {
      if (stop && *stop) return false; const bool last = b == 5; if (!last) steep(rest, EDGES[b], rate, part, i0); const std::vector<float> &low = last ? rest : part; const double k = 6.91 / T[b] / rate, fall = std::exp(-k); const int end = (int)roundUp(n * .85); double g = std::exp(-k * i0);
      for (int i = i0; i < n; i++, g *= fall) sum[i] = (float)(sum[i] + low[i] * (i > end ? g * (.5 + .5 * std::cos(PI * (i - end) / (n - end))) : g)); if (!last) for (int i = i0; i < n; i++) rest[i] -= low[i];
    }
  }
  const double own = std::sqrt(1 - SHARE * SHARE); for (int i = 0; i < n; i++) { const double l = L[i], r = Rt[i]; L[i] = (float)(l * own + r * SHARE); Rt[i] = (float)(r * own + l * SHARE); } return true;
}
double sideOf(bool drum, int t, double x) { return !drum ? clamp(x * .6, -.6, .6) : t == KICK || t == SNARE ? 0 : clamp(t == TOM ? (x - .4) * .9 : t == FLOOR ? .3 + (x - .62) * .4 : x * .3, -.45, .45); }
Faders fadersOf(double close, double over, double room, double wet) { constexpr double OVER = .6, ROOM = .4; return { close, wet * over * OVER, wet * room * ROOM, wet * std::hypot(over * OVER / std::sqrt(3.), room * ROOM), over * OVER }; }
}
