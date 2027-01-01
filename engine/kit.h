/* The kit: what is on the pads and how it is set. This is the part of engine.js that has nothing to do with the sound's own thread.
   A Kit is changed by one thread at a time (see plugin/desk.cpp). What it hands to the sound is a Shot: a picture of everything needed, which never changes once it is made. */
#pragma once
#include "cymbal-model.h"
#include "drum-model.h"
#include "json.h"
#include "macro.h"
#include "room-model.h"
#include <memory>
#include <string>
#include <vector>
namespace antinode {
constexpr int MOST = 12;                                             /* pieces in a kit */
/* Outputs beside the main one: one for each sort of drum, as far as there are enough, and the last for the room. As many as there can be pieces, so that every piece has one. The names are the host's to show, and never change with the kit. */
constexpr int OUTS = MOST + 1; extern const char *const OUT_NAMES[OUTS];
/* The band-pass filters of the cymbals' combs. The same for every cymbal, and only the sample rate matters. */
struct Filters { double rate = 0, co[(NB - COMBED) * 20], leak[(NB - COMBED) * NB], K[NB], mid[NB]; void make(double rate); };      /* K: how much of an even noise each comb band lets through. leak: how much of that comes from where each of the bands is */

struct Sitting { DrumPlace drum; CymbalPlace cymbal; };              /* what a hit in one place needs worked out ahead */
/* ---------- An electronic drum kit ----------
   Its hi-hat has a pedal, and that says how far open the cymbals are whatever note comes with the hit. So there the hi-hats of a kit are one pair, somewhere between closed and wide open. Each is worked out ahead at STEPS places in between, 0 being closed. */
constexpr int STEPS = 17;
struct Step { std::shared_ptr<const Cymbal> cm; std::shared_ptr<const std::vector<double>> plate; uint32_t model = 0; };
struct Pair { double open = 0, level = 0, force = 0; int row = -1; };      /* how loud the pair is at one of those places, and which of its pads is nearest */
/* What a note does then: play a piece as it is set, or a part of it that has a note of its own on such a kit. */
enum Way { PLAIN, RIMSHOT, RIM, EDGE, BELL, HATS, HATS_EDGE, HATS_HALF, FOOT_DOWN, FOOT_SPLASH }; struct Lead { signed char row = -1; unsigned char way = PLAIN; };
struct Humming { std::vector<Answer> list; std::vector<double> box; uint32_t id = 0; };      /* id: no two are ever the same */
struct Seen {                                                        /* one piece, as the sound sees it */
  uint64_t ch = 0; uint32_t model = 0; bool drum = true, mute = false; int type = 0, note = 0, low = -1, high = -1, key = -1, out = 0; bool poly = false; double r = 0, a = 0, force = 0, decay = 1, release = 6, level = 0, baseLevel = 0, open = 0;
  std::shared_ptr<const Drum> dm; std::shared_ptr<const Cymbal> cm; std::shared_ptr<const Sitting> at; std::shared_ptr<const std::vector<double>> plate; std::shared_ptr<const Humming> hum; std::shared_ptr<const std::vector<Step>> steps;
  float paths[PATHS * 4]; double left = 1, right = 1, near = 1, carry = 1, air = 1, blend = 0; uint64_t moves[2] = { 0, 0 };      /* moves: how many of the host's changes of where it is hit are in r and a already. See Player::aim */
  double main() const { return drum ? dm->mainF() : cm->main; }
};
struct Shot { std::vector<Seen> rows; std::vector<int> keys; double ring = 0, volume = .8; Faders faders{}; bool apart = false; signed char stand[128]; int pads = 0; Lead lead[128]; Pair pair[STEPS]; };      /* pads: see Settings. lead and pair are filled in when it is 1. keys: for each different drum in the kit, the piece that hums for it. stand: which row a note plays when no drum has it, or -1 */
struct Echo { std::vector<float> l, r; };

/* ---------- What can be turned ----------
   Numbered once and for all: a song saved today must find the same knobs tomorrow. */
enum { VOLUME, REVERB, SPILL, CLOSE, OVERHEADS, ROOM, SPACE, WALLS, CEILING, OVER_DISTANCE, OVER_SPREAD, ROOM_DISTANCE, ROOM_SPREAD, GLOBALS };
enum { LEVEL, SIZE, BODY, TIGHT, WIRES, DAMP, FORCE, DROP, DECAY, LETGO, MUTE, PAD_KNOBS, PLACE = PAD_KNOBS, TOWARDS, PAD_ALL };      /* for a cymbal: weight, bell or openness, rivets, tape, bloom. PLACE and TOWARDS: where it is hit, how far out and which way. They came later, so they have no place among the others in a host's list: see Desk::knobAt */
constexpr int PAD = 100, PAD_STEP = 20, NODE = 1000;                 /* the first knob of the first pad, and how many numbers each pad has kept for it. NODE: the same for the levels of a drum's patterns and a cymbal's octaves */
constexpr int SPOTS = PAD_ALL - PAD_KNOBS;
inline int padKnob(int pad, int knob) { return PAD + pad * PAD_STEP + knob; }
inline int nodeKnob(int pad, int node) { return NODE + pad * PAD_STEP + node; }
inline bool isPad(int k) { return k >= PAD && k < PAD + MOST * PAD_STEP && (k - PAD) % PAD_STEP < PAD_ALL; }
inline bool isNode(int k) { return k >= NODE && k < NODE + MOST * PAD_STEP && (k - NODE) % PAD_STEP < KEYS; }
inline bool isPad(int k, int knob) { return isPad(k) && (k - PAD) % PAD_STEP == knob; } inline bool isSpot(int k) { return isPad(k, PLACE) || isPad(k, TOWARDS); }
inline int padOf(int k) { return isPad(k) ? (k - PAD) / PAD_STEP : isNode(k) ? (k - NODE) / PAD_STEP : -1; }
/* Where a knob for the place of a hit points. r: 1 is the edge, and a drum can be hit a little further out, on the rim. a: a full turn, clockwise from the top. */
inline double spotAt(bool drum, int knob, double x) { return knob == PLACE ? (drum ? 1.08 : 1) * x : TAU * x; }

struct Row {
  uint64_t ch = 0; bool drum = true; DrumSound d, d0; CymbalSound c, c0; double r = 0, a = .7, level = .9, level0 = .9; bool mute = false; int note = -1, low = -1, high = -1, seat = -1; bool poly = false;      /* d0, c0, level0: what Reset goes back to. low/high: a range of notes, or -1 for the one note. note is then the base, with no transposition */
  std::shared_ptr<const Drum> dm; std::shared_ptr<const Cymbal> cm; uint32_t model = 0; bool stale = true; std::shared_ptr<const Sitting> at; uint32_t atModel = 0; double atR = -1; std::shared_ptr<const std::vector<double>> plate; std::shared_ptr<const Humming> hum; double humLevel = -1; uint32_t humModel = 0, plateModel = 0; std::shared_ptr<const std::vector<Step>> steps; std::string stepsFor;
  int type() const { return drum ? d.type : c.type; } const char *typeId() const { return drum ? drumBase(d.type).id : cymbalBase(c.type).id; }
  bool ranged() const { return low >= 0 && high >= low; }
  bool owns(int n) const { return ranged() ? n >= low && n <= high : n == note; }
};
struct Settings { double space = .4, walls = .5, ceiling = .5, close = 1, over = 1, away = 1, overAt[2] = { .6, .35 }, roomAt[2] = { 1.1, 3 }, room = .18, ring = 0, volume = .8; bool apart = false; int pads = 2; };      /* apart: each piece on an output of its own. pads: 2 waits for an electronic drum kit to make itself known by its pedal, and 1 is once it has. 0 never listens for one, which only the tests use. Like the volume they belong to the song and not to the kit */
struct Preset { std::string id, name, family; Json json; };
const std::vector<Preset> &presets();

class Kit {
 public:
  Kit();
  Settings S; std::vector<Row> rows; std::string kit = "rock"; Json own, view; bool edited = false; int sel = 0; MacroBook macros;      /* song-level mappings. Kept when the kit changes */
  bool load(int preset);                                             /* one of the built-in ones, in its own room. Volume, spill and the outputs are left alone */
  bool restore(const Json &, bool keep);                             /* keep: this is the same kit a little changed, so what has not changed rings on */
  Json state() const;
  int preset() const;
  /* knobs, by number: v is what the knob is about (centimetres, seconds, times), x is how far round it is, 0 to 1 */
  bool has(int knob) const; double get(int knob) const; void set(int knob, double v); double toValue(int knob, double x) const; double toTurn(int knob, double v) const;
  std::string words(int knob, double v) const; std::string name(int knob) const;
  void setPart(int row, int i, double v);
  std::string rowName(int row) const;
  House house() const { return houseOf(S.space, S.walls, S.ceiling); }
  std::vector<int> outs() const;                                     /* which output each row has when they are apart, from 1 */
  int standIn(int note) const;                                       /* for a note no drum has: the row that plays it, or -1 */
  std::shared_ptr<Shot> shot(const Filters &);                       /* rebuilds what has changed */
  void reuseBuilt(const Kit &from);                                  /* keep models already worked out for the same pieces */
  bool sameHeard(int row, const Kit &other) const;                   /* the same sound, but for how hard it is hit */
  void refit() { for (Row &w : rows) { w.plateModel = 0; w.stepsFor.clear(); } }            /* after the sample rate has changed */
 private:
  uint64_t next = 1; uint32_t models = 0; Row make(bool drum, int type); int freeNote(const Row &, const std::vector<Row> &) const; void notes(std::vector<Row> &) const; void pads(const Filters &, Shot &);
};
}
