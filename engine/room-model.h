/* The room and its microphones, moved over from room-model.js line by line. Read that one for why anything is as it is. */
#pragma once
#include "maths.h"
#include <atomic>
#include <vector>
namespace antinode {
constexpr double MIDDLE = .2;
struct House { double w, d, h, x0, x1, y0, y1, V, S, soak[9], t60[9], ring, bounce; };
House houseOf(double size, double walls, double ceiling);
struct Spot { double x, y, z; };
void micsIn(const House &, const double over[2], const double far[2], Spot out[4]);
/* Every way one piece's sound reaches the far mics: 28 lots of [signal, mic, seconds, loudness]. */
constexpr int PATHS = 28;
void pathsFrom(const House &, const Spot mics[4], const Spot &at, bool drum, float *out);
/* The rest of the room's echo, left and right. Gives up early, returning false, if stop becomes true. */
bool tailOf(const House &, double rate, std::vector<float> &l, std::vector<float> &r, const std::atomic<bool> *stop = nullptr);
struct Faders { double close, over, room, tail, straight; };
double sideOf(bool drum, int type, double x);                        /* how far left (-1) or right its close mic is turned */
Faders fadersOf(double close, double over, double room, double wet);
extern const Spot DRUM_AT[], CYMBAL_AT[], OBJECT_AT; extern const double DRUM_CARRY[], DRUM_AIR[], CYMBAL_CARRY[], CYMBAL_SPILL[], CYMBAL_BLEND[];
}
