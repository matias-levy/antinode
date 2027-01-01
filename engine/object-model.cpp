#include "object-model.h"
namespace antinode {
static const ObjectBase BASE{ "body", "Experimental body", .42, .36 };
const ObjectBase &objectBase() { return BASE; }
static int groupOf(int i, int j) { return std::min(OBJECT_KEYS - 1, i + j); }
static int groupOfF(double f, double pitch) { return std::min(OBJECT_KEYS - 1, std::max(0, (int)std::floor(std::log(std::max(f, pitch) / pitch) / std::log(2) * 1.15))); }
static double dampOf(double damp, double f) { return 1 + damp * damp * (7 + .04 * f / (1 + f / 3500)); }

std::shared_ptr<const Object> buildObject(const ObjectSound &p) {
  auto made = std::make_shared<Object>(); Object &D = *made; D.p = p; D.p.size = clamp(p.size, 40, 800); D.p.ratio = clamp(p.ratio, .5, 4); D.p.rotate = clamp(p.rotate, .25, 2.5); D.p.metal = clamp(p.metal, 0, 1); D.p.muffle = clamp(p.muffle, 0, 1);
  const double pitch = D.p.size, ratio = D.p.ratio, rotate = D.p.rotate, metal = D.p.metal, damp = D.p.muffle; Chance rnd(17); const double crowd = metal * metal, ring = 1 - .48 * crowd;
  for (int j = 0; j < OBJECT_ROWS; j++) for (int i = 0; i < OBJECT_COLS; i++) {
    const double f = pitch * std::pow(ratio, i) * std::pow(ratio * rotate, j) * (1 + (rnd() - .5) * .004);
    if (f < 20 || f > 16000) continue;
    const int g = groupOf(i, j); const double lev = D.p.levels[g];
    const double alpha = (1.6 + .011 * f) * dampOf(damp, f) * (1 + .18 * j) * ring;
    D.modes.push_back({ i, j, g, f, alpha, lev, rnd() * TAU }); D.top = std::max(D.top, f);
  }
  const int extra = (int)std::lround(crowd * OBJECT_CROWD), twins = metal > .55 ? (int)std::lround((metal - .55) / .45 * extra) : 0; const double lo = std::max(pitch * .92, 55.), hi = 14000;
  for (int k = 0; k < extra; k++) {
    const double u = (k + .5) / extra, f = lo * std::pow(hi / lo, std::pow(u, .62)) * (1 + (rnd() - .5) * (.008 + .03 * metal));
    const int g = groupOfF(f, pitch); const double lev = D.p.levels[g];
    const double alpha = (.42 + .0024 * f) * dampOf(damp, f) * (1.18 - .78 * metal) * (1 + .14 * u);
    if (f >= 20 && f <= 16000) { D.modes.push_back({ OBJECT_COLS + k, 0, g, f, alpha, lev, rnd() * TAU }); D.top = std::max(D.top, f); } else rnd();
  }
  for (int k = 0; k < twins; k++) {
    const ObjectMode *q = nullptr; for (const ObjectMode &m : D.modes) if (m.i == OBJECT_COLS + k && m.j == 0) { q = &m; break; } if (!q) { rnd(); rnd(); rnd(); continue; }
    const double f = q->f * (1 + (rnd() < .5 ? -1 : 1) * (.0035 + .012 * rnd()));
    D.modes.push_back({ q->i, 1, q->group, f, q->alpha * 1.04, q->lev, rnd() * TAU }); D.top = std::max(D.top, f);
  }
  D.main = D.modes.empty() ? ObjectMode{ 0, 0, 0, pitch, 4, 1, 0 } : D.modes[0]; if (D.top < pitch) D.top = pitch;
  std::vector<Part> parts; Hit probe{ BASE.hit, 0, .75, 5, true }; strike(D, probe, parts); double e = 0; for (const Part &q : parts) e += (q.L * q.L + q.R * q.R) / 2; D.ref = 1 / std::sqrt(e ? e : 1e-12);
  return made;
}

Struck strike(const Object &body, const Hit &hit, std::vector<Part> &parts) {
  const ObjectSound &p = body.p; Chance rnd(hit.seed); parts.clear(); const double metal = p.metal, crowd = metal * metal;
  const double v = std::max(.02, hit.force), r = std::min(hit.r, .985), ang = hit.angle;
  const double swing = (hit.raw ? 1 : body.ref * .31) * std::pow(v / .75, 1.15);
  const double contact = .0042 * std::pow(v / .75, -.28) * (1 - .25 * r * r) * (1 - .38 * crowd), fc = .59 / contact; const auto push = [&](double f) { return std::pow(1 + sq(f / fc), -.7); };
  double E = 0;
  for (const ObjectMode &q : body.modes) {
    const bool plate = q.i >= OBJECT_COLS; const double radial = plate ? (.42 + .58 * r) * (.55 + .45 * std::min(1., q.f / (body.p.size * 6))) : std::pow(.28 + .72 * r, q.i / 3.) * std::pow(1.05 - .55 * r, q.j / 2.);
    const double spin = plate ? (q.j ? std::sin(q.i * (ang - q.axis)) : std::cos((ang - q.axis) * (1 + q.i % 5))) : q.i ? std::cos(q.i * (ang - q.axis)) : 1;
    const double bright = plate ? (.28 + .72 * metal) * (.38 + .62 * r) * std::pow(std::max(q.f, 40.) / body.p.size, .08 + .18 * metal) : 1 + crowd * std::min(1.8, q.f / 1100);
    const double g = swing * q.lev * radial * spin * push(q.f) * bright / (1 + (plate ? .04 : .12 * q.i + .18 * q.j)), eng = g * g; E += eng;
    const double pick = TAU * q.f * std::sqrt(1 + sq(140 / q.f));
    const double bloom = plate ? metal * (.01 + .055 * std::min(1., q.f / 4500)) : crowd * .012 * std::min(1., q.f / 2000);
    Part o; o.f = q.f; o.alpha = q.alpha; o.L = g * pick * (.72 + .28 * std::cos(ang + .38)); o.R = g * pick * (.72 + .28 * std::cos(ang - .38)); o.up = g * pick * .55; o.round = g * pick * .48; o.phase = 0; o.delay = 0; o.onset = std::min(contact * .5, .22 / q.f) + bloom; o.sus = 1; o.kind = 0; o.w = eng; o.g = g; o.mode = -1; parts.push_back(o);
  }
  for (Part &q : parts) q.w /= E ? E : 1;
  const double unit = hit.raw ? 0 : .22 * std::pow(v / .75, 1.25);
  const auto put = [&](double f, double alpha, double L, double R, double g, int kind, double sus, double onset) { Part o; o.f = f; o.alpha = alpha; o.L = L; o.R = R; o.up = o.round = g; o.phase = 0; o.delay = 0; o.onset = onset; o.sus = sus; o.kind = kind; o.w = 0; o.g = 0; o.mode = -1; parts.push_back(o); };
  if (unit) {
    if (metal > 0) {
      const int wash = OBJECT_METAL + (int)std::lround(crowd * 56); const double lo = std::max(body.top * (.55 - .28 * metal), 280 + 620 * (1 - metal)), hi = 9800 + 2200 * metal;
      for (int i = 0; i < wash; i++) {
        const double f = lo * std::pow(hi / lo, (i + rnd()) / wash), g = unit * metal * (.11 + .14 * crowd) * (.5 + .7 * r) * std::pow(lo / f, .22 + .13 * (1 - metal)) * (.45 + rnd()), pan = rnd() - .5, sg = rnd() < .5 ? -1 : 1;
        put(f, (2.4 + .007 * f) * (1.25 - .9 * metal) * (1 + p.muffle), sg * g * (1 - pan * .5), sg * g * (1 + pan * .5), g, 1, .22 + .7 * metal, metal * (.018 + .07 * f / 9000));
      }
    }
    const double near = .7 + .4 * r;
    for (int i = 0; i < OBJECT_TAPS; i++) {
      const double u = (i + rnd()) / OBJECT_TAPS, f = 420 * std::pow(18, u), g = unit * near * .09 * std::pow(v / .75, .4) * (.4 + rnd()) * (1 - .35 * crowd), pan = rnd() - .5, sg = rnd() < .5 ? -1 : 1;
      put(f, 6.9 / (.018 + .01 * rnd()), sg * g * (1 - pan), sg * g * (1 + pan), g, 3, 0, 0);
    }
  }
  return { p.glide * std::pow(v, 1.15) * .55 * (1 - .55 * crowd), 0, contact };
}
}
