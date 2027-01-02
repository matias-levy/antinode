/* Object physics, moved over from object-model.js line by line. Read that one for why anything is as it is. */
#pragma once
#include "drum-model.h"
#include <memory>
#include <vector>
namespace antinode {
constexpr int OBJECT_KEYS = 12, OBJECT_COLS = 8, OBJECT_ROWS = 6, OBJECT_METAL = 28, OBJECT_TAPS = 18, OBJECT_CROWD = 240, OBJECT_COLS2 = 6, OBJECT_ROWS2 = 4, OBJECT_COMBS = 4, OBJECT_COMB_PEAKS = 7;
struct ObjectBase { const char *id, *name; double hit, d; };
const ObjectBase &objectBase();
struct ObjectSound { int type = 0; double size = 180, ratio = 1.5, rotate = 1, metal = .25, muffle = 0, glide = 1, pitch2 = 270, ratio2 = 1.5, rotate2 = 1, mix2 = 0, comb = 0, feedback = .55, diffuse = 0, spread = .4, levels[OBJECT_KEYS], force = .75, decay = 1, release = 6; ObjectSound() { for (double &l : levels) l = 1; } };
struct ObjectMode { int i, j, group; double f, alpha, lev, axis; };
struct Object {
  ObjectSound p; std::vector<ObjectMode> modes; ObjectMode main; double ref = 1, top = 0;
  double mainF() const { return main.f; }
};
std::shared_ptr<const Object> buildObject(const ObjectSound &);
Struck strike(const Object &, const Hit &, std::vector<Part> &parts);
}
