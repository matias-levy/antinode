/* Everything the plugin does that has nothing to do with VST: who may touch the kit, how changes reach the sound, what the window and the host are told, and what is kept on disk.

   Three threads:
     the sound's     calls turn, note and play, and never waits for anything
     a worker        builds what the sound needs after a change, and throws away what it is done with
     the window's    calls everything else (on a Mac this is the program's main thread) */
#pragma once
#include "../engine/player.h"
#include "bell.h"
#include "store.h"
#include "upsample.h"
#include <atomic>
#include <mutex>
#include <string>
#include <thread>
#include <vector>
namespace antinode {
constexpr int KIT_CHOICE = 90;                                        /* the number of the knob that chooses a kit */
constexpr int KNOBS = GLOBALS + 1 + MOST * (PAD_KNOBS + SPOTS + KEYS);
constexpr int GRAB = -2, CONTROL = 2000;
struct Note { int at, note; double velocity; int knob = -1; };        /* at: sample in this block. velocity 0 lets go. knob: if it is not -1 this is no note. GRAB: a hand on the cymbal that the note plays, and velocity is how hard. A knob: the host changing where notes land from here on, and velocity is how far round it is. From CONTROL on: what an electronic drum kit says about its pedal or its next hit, by the number of the controller */
/* All that a host asks for in one block, in order. It may land every note somewhere else, so a change of place goes with the notes and not with the other knobs, and comes before a note of the same moment. So does what a drum kit says of its pedal. Every note and grab of the block first, then the changes. */
class Score {
  static constexpr int NOTES = 1024, ALL = 2 * NOTES; Note l[ALL]; int n = 0;
 public:
  void clear() { n = 0; } const Note *all() const { return l; } int size() const { return n; }
  bool note(int at, int note, double velocity, int what = -1) { if (n >= NOTES) return false; int k = n++; while (k > 0 && l[k - 1].at > at) { l[k] = l[k - 1]; k--; } l[k] = { at, note, velocity, what }; return true; }
  bool place(int at, int knob, double x) {
    int k = n; while (k > 0 && (l[k - 1].at > at || (l[k - 1].at == at && l[k - 1].knob < 0))) k--; for (int i = k - 1; i >= 0 && l[i].knob >= 0; i--) if (l[i].knob == knob && (knob != CONTROL + PEDAL || l[i].at == at || n >= ALL)) { l[i].velocity = x; return true; }      /* no note since the last change of the same knob, so nobody would hear that one. A pedal is heard all the way */
    if (n >= ALL) return false; for (int i = n++; i > k; i--) l[i] = l[i - 1]; l[k] = { at, 0, x, knob }; return true;
  }
};

/* The outputs beside the main one, for a host that has any use for them. asked: which it listens to, a bit for each. to: where they go, left and right. loud, filled in by play(): which had more in them than silence. */
struct Outs { unsigned asked = 0, loud = 0; float *to[OUTS][2] = {}; };

class Desk {
 public:
  struct Host { virtual ~Host() {} virtual void begin(int knob) = 0; virtual void perform(int knob, double x) = 0; virtual void end(int knob) = 0; virtual void renamed() = 0; virtual void dirty() = 0; };      /* what the plugin tells the host, from the window's thread */
  Desk(); ~Desk(); Host *host = nullptr;

  /* ---- the sound ---- */
  void activate(double rate); void deactivate(); 
  static int lateAt(double rate);                                     /* how many samples late everything is, at this rate */
  int latency() const { return up[0].late(); } double soundRate() const { return rate; } double tail();      /* tail: seconds until the longest sound in the kit has died away */
  bool turn(int knob, double x);                                      /* automation. x: how far round, 0 to 1. Changes of where a note lands are better given to play(). Returns false if the window has only just turned it */
  bool play(float *left, float *right, int n, const Note *, int notes, Outs *outs = nullptr);      /* returns false if there was nothing but silence. Whatever the host does not listen to elsewhere is in left and right, which may be nullptr if it does not want those */
  void silence() { hushed = true; } void offline(bool on) { bouncing = on; bell.ring(); }      /* the bell: what changed meanwhile was left for play() to see to, and there may have been no play() since */

  /* ---- knobs ---- */
  static int knobAt(int i); static int indexOf(int knob);             /* -1 if there is no such one */
  double turned(int knob); void turnFromHost(int knob, double x); void choose(int preset);      /* choose: puts a built-in kit on afresh, even if it is the one this began as */
  std::string text(int knob, double x); bool read(int knob, const std::string &, double &x); std::string title(int knob);

  /* ---- a song's own copy ---- */
  std::string save(); bool load(const std::string &);

  /* ---- the window. Everything said is JSON ---- */
  std::string boot();                                                 /* what a new window needs to know before it draws */
  void hear(const std::string &message); std::string news();          /* news: what there is to tell it, or "" */
  void windowGone(); void windowSize(double &w, double &h);           /* before the window has had a chance to say */
  void *window = nullptr;                                             /* whichever VST3 window has it. There is only ever one */
  double kit_size(int row) { std::lock_guard<std::mutex> g(lock); const Row &w = kit.rows[row]; return w.kind == PIECE_OBJECT ? w.o.size : w.drum ? w.d.size : w.c.size; }      /* for the tests */
  struct Wish { double w = 0, h = 0; bool resize = false; int typing = -1; }; Wish wish();      /* what the window wants of the frame around it */
 private:
  struct Hand { uint64_t ch; int token; float r, a, force; const Sitting *at; };      /* a hit from the window, or, with no ch, letting go */
  std::mutex stage;                                                   /* held while the player is made or taken away, and by the window while it uses it: a host may do both at once. Never by the sound, and never while the host is told something */
  std::mutex lock; Kit kit; uint64_t version = 1; bool stale = true, shifted = false, dirtied = false; struct Known { double knobs[KNOBS]; std::string shape; int letter = -1; } known[32], base; int letter = 0, heard = 0;      /* The plugin and the window write to each other at the same time, so letters pass on the way. Each says which one its writer had last read. base: what the window's letters are measured against, kept for as long as it goes by the same letter. known: the kit as the window knew it after each of the last letters it was sent. heard: the last one that came from it */
  std::unique_ptr<Player> player; Filters filters; double rate = 48000; int times = 1; Upsampler up[2]; float ready[2][512]; int have = 0, at = 0; bool lastQuiet = true;
  std::unique_ptr<Upsampler[]> more; float apart[OUTS][2][512]; unsigned listening = 0, full = 0; int wet[OUTS] = {};      /* the same for the other outputs. more: only at rates that need it. full: which have anything in them. wet: for how many more blocks something is on its way through the upsampler */
  std::thread worker; Bell bell; std::atomic<bool> quitting{ false }, bouncing{ false }, hushed{ false }, watched{ false }, stepped{ false };      /* stepped: a hi-hat pedal has gone down, so an electronic drum kit is playing */
  std::atomic<const Shot *> nextShot{ nullptr }; std::atomic<const Echo *> nextEcho{ nullptr }; Chute<const Shot *, 32> oldShots; Chute<const Echo *, 8> oldEchoes; Chute<const Sitting *, 128> oldSeats; Chute<Hand, 64> hands; Hand late{}; int lateFor = 0; struct Holding { int token, id; } holding[32]; int held = 0;
  std::atomic<float> wanted[KNOBS]; std::atomic<uint32_t> changed[(KNOBS + 31) / 32]; std::atomic<uint32_t> byWindow[KNOBS], bySound[KNOBS];
  std::atomic<uint64_t> moves[MOST][SPOTS]; uint64_t moved[MOST][SPOTS] = {};      /* how often the host has changed where each piece is hit, and how many of those are in the kit */
  uint64_t built = 0; std::string echoKey; std::mutex echoLock, broom; std::atomic<bool> cancel{ false }; std::atomic<float> glow[MOST]; std::atomic<uint64_t> glowCh[MOST]; int sinceGlow = 0; bool glowed = false; uint32_t glowAt = 0;
  Wish want; uint32_t toldAt = 0; int kitsSeen = 0; Json saved = Json::array(); std::vector<int> touching; uint32_t touchedAt = 0; bool gripped = false;      /* gripped: a hand is on something in the window, moving or not */
  void work(); void takeTurns(); void apply(int knob, double x); void buildShot(); std::string roomKey() const; void buildEcho(); void sweep(); static void values(const Kit &, double *); static std::string shapeOf(const Kit &); void written(); void pickUp(); void takeHand(const Hand &); void step(bool &loud); void tellKnobs(const std::vector<int> &); void endTouches(); void merge(const Json &, int read);
};
}
