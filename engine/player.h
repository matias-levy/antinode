/* The sound's own side. Everything here runs on the thread that makes the sound, so nothing waits, locks or asks for memory.
   Does what sound() and the messages in engine.js do, straight to the synthesizer. */
#pragma once
#include "bank.h"
#include "kit.h"
#include <atomic>
#include <memory>
namespace antinode {
/* A row of slots between two threads: one puts in, the other takes out. */
template <class T, int N> class Chute {
  T slot[N]; std::atomic<unsigned> in{ 0 }, out{ 0 };
 public:
  bool put(const T &v) { const unsigned i = in.load(std::memory_order_relaxed); if (i - out.load(std::memory_order_acquire) >= (unsigned)N) return false; slot[i % N] = v; in.store(i + 1, std::memory_order_release); return true; }
  bool full() const { return in.load(std::memory_order_relaxed) - out.load(std::memory_order_acquire) >= (unsigned)N; }
  bool take(T &v) { const unsigned o = out.load(std::memory_order_relaxed); if (o == in.load(std::memory_order_acquire)) return false; v = slot[o % N]; out.store(o + 1, std::memory_order_release); return true; }
};
static_assert(Bank::OWN == MOST, "an output for every piece");
/* What an electronic drum kit says besides its notes, by the number of the controller: how far down the pedal of the hi-hat is, and how far out the next hit on the snare, the ride and the toms is. */
enum { PEDAL = 4, SNARE_SPOT = 16, RIDE_SPOT, TOM_SPOT }; constexpr int CONTROLS[] = { PEDAL, SNARE_SPOT, RIDE_SPOT, TOM_SPOT };
struct Struck1 { uint64_t ch; int row, id; float force, r, a; };     /* a hit, told to the window */
class Player {
 public:
  Player(); ~Player();
  void begin(double rate);                                           /* not while playing. Everything is forgotten */
  /* Takes over the shot or echo it is given and hands back the one it is done with, if any. */
  const Shot *wear(const Shot *); const Echo *hang(const Echo *); const Echo *finished() { const Echo *e = done; done = nullptr; return e; }
  int hit(int row, double r, double a, double force, const Sitting *at = nullptr, bool tell = true, int step = -1, int foot = 0, double tune = 1);      /* returns the hit's number, or 0 if nothing sounds. step: how far open a hi-hat is under its pedal, or -1 for as it is set. foot: 1 if the pedal does it and no stick, 2 if it is the pedal letting go. tune: how far the body is transposed, 1 being as it is set */
  void letGo(int id); void aim(int row, int knob, double x, uint64_t move);      /* where the keys land from now on: knob is PLACE or TOWARDS, x how far round it is. move: the number of this change, so that a shot made before it does not undo it */
  void note(int note, double velocity); void noteOff(int note); void silence();
  void onceHit(int row, double force, double level, double decay, double release, double r, double a, double snares, double muffle, double glide, bool place, bool way); void clearOnce();      /* what a velocity mapping adds to the next hit of that piece. The shot itself is left as it is */
  void loud(int row, double level, bool jump = false);               /* the body's volume while it rings. jump: a drum starts there at once */
  void control(int number, double x); void grab(int note, double how);      /* what else an electronic drum kit sends, 0 to 1. grab: a hand on the cymbal which that note plays, and 0 when it lets go. Neither does anything unless the shot says there is such a kit */
  void step(); const float *left() const { return L; } const float *right() const { return R; }      /* 64 samples */
  void open(int which) { if (which != opened) bank->open(opened = which); }      /* the outputs beside the main one that are in use, a bit for each. What has one leaves the mix for it */
  int sounding() const { return bank->sounding(); } const float *own(int o, int side) const { return bank->own + (2 * o + side) * 64; }      /* those with something in them, and the samples */
  int glow(uint64_t *ch, float *how);                                /* how strongly each piece is ringing, 0 to 1 */
  bool resting() const { return quiet > restAfter; }
  bool building() const { return coming || walls; }                  /* the room is not there yet */
  void chance(uint64_t seed) { luck.s = seed; }
  Bank &synth() { return *bank; } const Shot *shot() const { return now; }
  Chute<Struck1, 256> told;                                          /* hits, for the window to show */
  bool master = true;                                                /* off for the tests, which listen before the last volume */
 private:
  struct Live { uint64_t ch; int slot, out; uint32_t model, plate, hum; float paths[PATHS * 4]; double main, crowd; int type; double open; int step = -1, wait = -1; double held = 0, firm = 0, heard = 1, tune = 1; };      /* step: which of its steps a hi-hat is at, or -1 if it is as it is set. held: how hard a hand holds the cymbal. firm: the foot that has just closed it. wait: where the pedal was then, if it had yet to say that it is down: until it does, or goes up from there, the pair stays closed. heard: the level last sent to the synthesizer. tune: how far a shared body is transposed from the last note */
  struct Aim { double x[SPOTS] = {}; uint64_t move[SPOTS] = {}; unsigned seen = 0; } aims[MOST]; Sitting there;      /* there: what a hit in a place of the host's needs, worked out as the note is played */
  struct Down { int id, note, blocks; bool off; };
  std::unique_ptr<Bank> bank; double rate = 48000; const Shot *now = nullptr; Live live[MOST]; int lives = 0; Down down[64]; int downs = 0; int next = 1, opened = 0; Luck luck{ 1 }; std::vector<Part> parts; std::vector<double> amps, stirs; double gain = 0; float L[64], R[64]; long quiet = 0, restAfter = 0; bool started = false;
  struct Once { bool on = false, place = false, way = false; double force = 0, level = 0, decay = 1, release = 6, r = 0, a = 0, snares = -1, muffle = -1, glide = -1; } once[MOST];
  const Echo *coming = nullptr, *walls = nullptr; int wallAt = 0, wallB = 0; const Echo *done = nullptr;
  /* The pedal: which step it is at, -1 if it has not been heard from. moved: ringing cymbals have yet to follow it. spot: where the kit says its hits land, and the number of that message: a piece that has been set to be hit elsewhere since goes by that. clock counts blocks, shutAt is when the pedal last closed the hi-hat, and stamp how hard the foot came down, until it is up again. */
  int pedal = -1, sinceMoved = 0; bool moved = false; long clock = 0, shutAt = -100000; double stamp = 0; struct { double x = 0; unsigned said = 0; } spot[3]; unsigned said = 0;
  struct Look { const Cymbal *cm; const std::vector<double> *plate; uint32_t model; double open, level; }; Look look(const Seen &, int step) const; int stepOf(const Seen &w) const { return w.steps ? pedal : -1; } void follow(); void hold(Live &v) { bank->damp(v.slot, v.held + v.firm); } double setAt(int row) const; double spotOf(int row, double set) const; void play(int row, int note, double force, double r, int step, int foot = 0, bool tell = true); void pad(int note, const Lead &, double hard); void forget();
  Live *find(uint64_t ch); void put(const double *p, int n, int at = 0); void sendPlate(Live &, const Seen &, int step = -1); void sendHum(Live &, const Seen &); void build();
};
}
