/**
 * Sound for the game (docs/audio.md): every effect and music loop is synthesized here with the
 * Web Audio API at run time, so there are no audio files. One AudioContext, created on the
 * first tap or key press after sound is turned on (browser autoplay rules), feeding
 *
 *   effects bus ─┐
 *                ├─ master ─ compressor ─ speakers
 *   music bus  ──┘
 *
 * Nothing here throws: without Web Audio (tests, old browsers) every call is a no-op.
 * What a game change should sound like is decided in soundCues.ts (pure, tested).
 */
import type { Cue, MusicTrack } from "./soundCues.js";

export interface AudioSettings {
  enabled: boolean;
  /** 0-100 */
  music: number;
  /** 0-100 */
  effects: number;
}

/** What the engine did, for tests and the browser console (window.__firetopAudio). */
export const audioDebug = {
  /** Effects actually synthesized, in order. */
  played: [] as Cue[],
  /** play() calls that stayed silent (sound off, not unlocked yet, no Web Audio). */
  skipped: 0,
  /** The music track playing now. */
  track: null as MusicTrack | null,
  /** The context and its buses exist. */
  graph: false,
  state: "none" as string,
};

const FADE = 1; // seconds, music crossfades
const CUE_GAP = 0.16; // seconds between cues played together

let settings: AudioSettings = { enabled: false, music: 40, effects: 70 };
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let fxBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let gestured = false;
let wanted: MusicTrack | null = null;
let playing: { track: MusicTrack; out: GainNode; stop: (at: number) => void } | null = null;
let installed = false;

function AudioCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function hidden(): boolean {
  return typeof document !== "undefined" && document.hidden;
}

/** Linear 0-100 slider to gain, with a gentle curve so the low end is usable. */
function level(v: number): number {
  const x = Math.max(0, Math.min(100, v)) / 100;
  return x * x;
}

function safe(fn: () => void) {
  try {
    fn();
  } catch {
    /* audio is never worth breaking the page for */
  }
}

/** Build the context and buses (once), and resume it. Call from a user gesture when possible. */
function ensure(): AudioContext | null {
  if (!settings.enabled || !gestured) return null;
  if (!ctx) {
    const Ctor = AudioCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      master = ctx.createGain();
      master.gain.value = 0.8;
      musicBus = ctx.createGain();
      fxBus = ctx.createGain();
      musicBus.connect(master);
      fxBus.connect(master);
      master.connect(comp);
      comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      audioDebug.graph = true;
      ctx.onstatechange = () => { audioDebug.state = ctx?.state ?? "none"; };
      applyVolumes();
    } catch {
      ctx = null;
      return null;
    }
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  audioDebug.state = ctx.state;
  return ctx;
}

function applyVolumes() {
  if (!ctx || !musicBus || !fxBus) return;
  const t = ctx.currentTime;
  const music = settings.enabled && !hidden() ? level(settings.music) * 0.6 : 0;
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setTargetAtTime(music, t, 0.15);
  fxBus.gain.cancelScheduledValues(t);
  fxBus.gain.setTargetAtTime(settings.enabled ? level(settings.effects) : 0, t, 0.05);
}

/** First tap or key press: unlock audio (if sound is on), then start the wanted music. */
function onGesture() {
  gestured = true;
  safe(() => {
    if (ensure()) syncMusic();
  });
}

function onVisibility() {
  safe(() => {
    applyVolumes();
    if (!hidden()) syncMusic();
  });
}

/** Listen for the first gesture and for the tab being hidden. Safe to call more than once. */
export function installAudio() {
  if (installed || typeof window === "undefined" || typeof document === "undefined") return;
  installed = true;
  safe(() => {
    window.addEventListener("pointerdown", onGesture, { capture: true });
    window.addEventListener("keydown", onGesture, { capture: true });
    document.addEventListener("visibilitychange", onVisibility);
    (window as unknown as { __firetopAudio?: typeof audioDebug }).__firetopAudio = audioDebug;
  });
}

/** Call inside a click handler that turns sound on, so the browser lets it start right away. */
export function unlockAudio() {
  onGesture();
}

export function configureAudio(next: AudioSettings) {
  safe(() => {
    const wasOn = settings.enabled;
    settings = { ...next };
    if (settings.enabled) {
      if (ensure()) syncMusic();
    } else if (wasOn && ctx) {
      stopMusic();
    }
    applyVolumes();
    // Nothing plays with sound off: let the context sleep.
    if (!settings.enabled && ctx && ctx.state === "running") void ctx.suspend().catch(() => {});
  });
}

/** Play an effect now, or several one after another. Silent when sound is off. */
export function play(name: Cue | Cue[]) {
  const list = Array.isArray(name) ? name : [name];
  safe(() => {
    const c = settings.enabled ? ensure() : null;
    if (!c || !fxBus || c.state === "closed") {
      audioDebug.skipped += list.length;
      return;
    }
    list.forEach((cue, i) => {
      const make = SOUNDS[cue];
      if (!make) return;
      make(c, fxBus!, c.currentTime + 0.02 + i * CUE_GAP);
      audioDebug.played.push(cue);
    });
  });
}

/** The music to play (null for none). Changes crossfade over about a second. */
export function setMusic(track: MusicTrack | null) {
  wanted = track;
  safe(syncMusic);
}

function syncMusic() {
  const c = ctx;
  if (!c || !musicBus || !settings.enabled) return;
  if (playing?.track === wanted) return;
  stopMusic();
  if (!wanted) return;
  const t = c.currentTime;
  const out = c.createGain();
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(1, t + FADE);
  out.connect(musicBus);
  const stop = MUSIC[wanted](c, out);
  playing = { track: wanted, out, stop };
  audioDebug.track = wanted;
}

function stopMusic() {
  if (!playing || !ctx) {
    playing = null;
    audioDebug.track = null;
    return;
  }
  const { out, stop } = playing;
  const t = ctx.currentTime;
  out.gain.cancelScheduledValues(t);
  out.gain.setValueAtTime(out.gain.value, t);
  out.gain.linearRampToValueAtTime(0, t + FADE);
  stop(t + FADE + 0.05);
  setTimeout(() => safe(() => out.disconnect()), (FADE + 0.2) * 1000);
  playing = null;
  audioDebug.track = null;
}

// ---------------------------------------------------------------------------------------------
// Synthesis helpers. Every sound is short, quiet and soft-edged: envelopes never start or end
// at full level, and the master compressor keeps sums in check.

type Make = (c: AudioContext, out: AudioNode, t: number) => void;

/** A gain envelope: rise to `peak` in `a` seconds, then fall away over `d`. */
function env(c: AudioContext, out: AudioNode, t: number, a: number, peak: number, d: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  g.connect(out);
  return g;
}

function tone(
  c: AudioContext, out: AudioNode, t: number,
  o: { freq: number; to?: number; type?: OscillatorType; a?: number; d: number; peak: number; detune?: number },
) {
  const osc = c.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, t);
  const a = o.a ?? 0.01;
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + a + o.d);
  if (o.detune) osc.detune.value = o.detune;
  osc.connect(env(c, out, t, a, o.peak, o.d));
  osc.start(t);
  osc.stop(t + a + o.d + 0.05);
}

function noise(
  c: AudioContext, out: AudioNode, t: number,
  o: { filter: BiquadFilterType; freq: number; to?: number; q?: number; a?: number; d: number; peak: number },
) {
  if (!noiseBuf) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = o.filter;
  f.frequency.setValueAtTime(o.freq, t);
  const a = o.a ?? 0.005;
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + a + o.d);
  f.Q.value = o.q ?? 1;
  src.connect(f);
  f.connect(env(c, out, t, a, o.peak, o.d));
  src.start(t, Math.random() * 0.5);
  src.stop(t + a + o.d + 0.05);
}

/** A soft bell: a sine and a quieter inharmonic partial, long decay. */
function bell(c: AudioContext, out: AudioNode, t: number, freq: number, peak: number, d = 1.1) {
  tone(c, out, t, { freq, a: 0.005, d, peak });
  tone(c, out, t, { freq: freq * 2.76, a: 0.003, d: d * 0.4, peak: peak * 0.25 });
}

const SOUNDS: Record<Cue, Make> = {
  // A few short clicks of bandpassed noise, like dice on a table.
  dice: (c, o, t) => {
    let at = t;
    for (let i = 0; i < 4; i++) {
      noise(c, o, at, { filter: "bandpass", freq: 2200 + Math.random() * 1600, q: 3, d: 0.03, peak: 0.35 });
      at += 0.04 + Math.random() * 0.05;
    }
    tone(c, o, at, { freq: 180, d: 0.05, peak: 0.12 });
  },
  // Two low thumps of lowpassed noise.
  step: (c, o, t) => {
    noise(c, o, t, { filter: "lowpass", freq: 260, d: 0.09, peak: 0.5 });
    noise(c, o, t + 0.2, { filter: "lowpass", freq: 230, d: 0.09, peak: 0.4 });
  },
  // A heavy door: a falling low tone with a dull knock.
  door: (c, o, t) => {
    tone(c, o, t, { freq: 95, to: 55, type: "triangle", a: 0.02, d: 0.45, peak: 0.3 });
    noise(c, o, t, { filter: "lowpass", freq: 420, to: 200, d: 0.3, peak: 0.25 });
  },
  // Two detuned low sawtooths through a lowpass, with a fast wobble on the level.
  growl: (c, o, t) => {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 380;
    const g = env(c, o, t, 0.08, 0.22, 0.6);
    const wob = c.createGain();
    wob.gain.value = 0.6;
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    lfo.frequency.value = 11;
    lfoGain.gain.value = 0.4;
    lfo.connect(lfoGain);
    lfoGain.connect(wob.gain);
    f.connect(wob);
    wob.connect(g);
    for (const [freq, det] of [[68, 0], [70.5, 12]] as const) {
      const osc = c.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.8, t + 0.7);
      osc.detune.value = det;
      osc.connect(f);
      osc.start(t);
      osc.stop(t + 0.75);
    }
    lfo.start(t);
    lfo.stop(t + 0.75);
  },
  // A short noise burst and a metallic ping (two inharmonic partials).
  hit: (c, o, t) => {
    noise(c, o, t, { filter: "bandpass", freq: 1600, q: 1.2, d: 0.07, peak: 0.4 });
    tone(c, o, t + 0.01, { freq: 1760, type: "triangle", d: 0.35, peak: 0.12 });
    tone(c, o, t + 0.01, { freq: 2637, d: 0.25, peak: 0.06 });
  },
  // A dull blow and a dropping tone.
  hurt: (c, o, t) => {
    noise(c, o, t, { filter: "lowpass", freq: 700, d: 0.12, peak: 0.4 });
    tone(c, o, t, { freq: 170, to: 85, type: "triangle", d: 0.28, peak: 0.25 });
  },
  // A sharp snap: a very short bright click and a quick falling square.
  trap: (c, o, t) => {
    noise(c, o, t, { filter: "highpass", freq: 2500, d: 0.03, peak: 0.45 });
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 1200;
    f.connect(o);
    tone(c, f, t, { freq: 320, to: 90, type: "square", d: 0.1, peak: 0.14 });
  },
  // A click, then two small rising notes.
  disarm: (c, o, t) => {
    noise(c, o, t, { filter: "bandpass", freq: 3000, q: 4, d: 0.02, peak: 0.3 });
    tone(c, o, t + 0.06, { freq: 660, d: 0.12, peak: 0.12 });
    tone(c, o, t + 0.16, { freq: 880, d: 0.2, peak: 0.12 });
  },
  // A bright rising arpeggio (A major).
  pickup: (c, o, t) => {
    [880, 1109, 1319, 1760].forEach((f, i) => tone(c, o, t + i * 0.065, { freq: f, type: "triangle", d: 0.18, peak: 0.12 }));
  },
  // Bubbles: quick upward sine sweeps.
  potion: (c, o, t) => {
    for (let i = 0; i < 5; i++) {
      const base = 280 + Math.random() * 260;
      tone(c, o, t + i * 0.07 + Math.random() * 0.03, { freq: base, to: base * 2.6, a: 0.005, d: 0.07, peak: 0.13 });
    }
  },
  // Two soft crunches.
  eat: (c, o, t) => {
    noise(c, o, t, { filter: "bandpass", freq: 900, q: 0.8, d: 0.08, peak: 0.3 });
    noise(c, o, t + 0.22, { filter: "bandpass", freq: 750, q: 0.8, d: 0.08, peak: 0.25 });
  },
  // Paper: a short rising noise sweep.
  scroll: (c, o, t) => {
    noise(c, o, t, { filter: "bandpass", freq: 700, to: 2600, q: 1.5, a: 0.05, d: 0.25, peak: 0.18 });
  },
  // Stone on stone: a falling bandpassed scrape and a low knock.
  tile: (c, o, t) => {
    noise(c, o, t, { filter: "bandpass", freq: 520, to: 240, q: 2.5, a: 0.04, d: 0.35, peak: 0.35 });
    tone(c, o, t + 0.3, { freq: 110, to: 80, d: 0.12, peak: 0.15 });
  },
  // A small shimmer, two high notes with a little vibrato.
  luck: (c, o, t) => {
    tone(c, o, t, { freq: 1568, a: 0.02, d: 0.4, peak: 0.07, detune: 8 });
    tone(c, o, t + 0.08, { freq: 2093, a: 0.02, d: 0.45, peak: 0.06, detune: -8 });
  },
  // A slow warm breath: two quiet low notes.
  rest: (c, o, t) => {
    tone(c, o, t, { freq: 220, a: 0.25, d: 0.7, peak: 0.08 });
    tone(c, o, t, { freq: 330, a: 0.3, d: 0.6, peak: 0.05 });
  },
  // Reaching the camp: a soft rising fifth.
  camp: (c, o, t) => {
    bell(c, o, t, 523, 0.09, 0.8);
    bell(c, o, t + 0.22, 784, 0.08, 0.9);
  },
  // A wrong key: a dull clunk.
  lock: (c, o, t) => {
    noise(c, o, t, { filter: "bandpass", freq: 1200, q: 3, d: 0.03, peak: 0.3 });
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 500;
    f.connect(o);
    tone(c, f, t + 0.02, { freq: 120, type: "square", d: 0.15, peak: 0.18 });
  },
  // Falling: a long descending tone.
  fall: (c, o, t) => {
    tone(c, o, t, { freq: 440, to: 98, type: "triangle", a: 0.02, d: 0.85, peak: 0.18 });
    tone(c, o, t + 0.05, { freq: 330, to: 73, a: 0.02, d: 0.8, peak: 0.08 });
  },
  // Someone else moved: a single, very quiet distant step.
  otherMove: (c, o, t) => {
    noise(c, o, t, { filter: "lowpass", freq: 220, d: 0.08, peak: 0.14 });
  },
  // Your turn: two soft bell tones.
  yourTurn: (c, o, t) => {
    bell(c, o, t, 784, 0.12);
    bell(c, o, t + 0.28, 1175, 0.1);
  },
  // Victory: a short major arpeggio, then the chord.
  win: (c, o, t) => {
    [523, 659, 784, 1047].forEach((f, i) => tone(c, o, t + i * 0.12, { freq: f, type: "triangle", d: 0.2, peak: 0.13 }));
    for (const f of [523, 659, 784, 1047]) tone(c, o, t + 0.52, { freq: f, type: "triangle", a: 0.03, d: 1.2, peak: 0.07 });
  },
  // Someone else won: a quieter falling third.
  gameOver: (c, o, t) => {
    bell(c, o, t, 659, 0.09);
    bell(c, o, t + 0.35, 523, 0.08, 1.4);
  },
  // A low minor chord, filtered dark, fading slowly.
  loss: (c, o, t) => {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(300, t + 1.4);
    f.connect(o);
    for (const freq of [110, 130.8, 164.8]) tone(c, f, t, { freq, type: "sawtooth", a: 0.08, d: 1.4, peak: 0.06 });
  },
  // A card turned over: a soft airy whoosh.
  card: (c, o, t) => {
    noise(c, o, t, { filter: "highpass", freq: 1500, to: 4000, a: 0.03, d: 0.15, peak: 0.12 });
  },
  uiClick: (c, o, t) => tone(c, o, t, { freq: 1200, d: 0.04, peak: 0.08 }),
  uiCreate: (c, o, t) => {
    tone(c, o, t, { freq: 660, type: "triangle", d: 0.12, peak: 0.1 });
    tone(c, o, t + 0.1, { freq: 990, type: "triangle", d: 0.2, peak: 0.1 });
  },
  uiSeat: (c, o, t) => bell(c, o, t, 1047, 0.1, 0.8),
  uiStart: (c, o, t) => {
    [523, 659, 784].forEach((f, i) => bell(c, o, t + i * 0.14, f, 0.08, 0.9));
  },
};

// ---------------------------------------------------------------------------------------------
// Music: endless drones built from oscillators, so they loop without a seam. Each returns a
// function that stops it at a given time.

type Music = (c: AudioContext, out: AudioNode) => (at: number) => void;

function drone(c: AudioContext, out: AudioNode, o: {
  notes: [number, OscillatorType, number][]; cutoff: number; sweep: number; sweepHz: number;
  pulse?: { freq: number; rate: number; level: number };
  drips?: boolean;
}): (at: number) => void {
  const t = c.currentTime;
  const nodes: (OscillatorNode | AudioBufferSourceNode)[] = [];
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = o.cutoff;
  f.Q.value = 2;
  f.connect(out);
  // Slow filter movement.
  const lfo = c.createOscillator();
  lfo.frequency.value = o.sweepHz;
  const lfoGain = c.createGain();
  lfoGain.gain.value = o.sweep;
  lfo.connect(lfoGain);
  lfoGain.connect(f.frequency);
  nodes.push(lfo);
  for (const [freq, type, gain] of o.notes) {
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = (Math.random() - 0.5) * 10;
    const g = c.createGain();
    g.gain.value = gain;
    osc.connect(g);
    g.connect(f);
    nodes.push(osc);
  }
  if (o.pulse) {
    // A slow low pulse, like a far-off heartbeat.
    const osc = c.createOscillator();
    osc.frequency.value = o.pulse.freq;
    const amp = c.createGain();
    amp.gain.value = o.pulse.level / 2;
    const rate = c.createOscillator();
    rate.frequency.value = o.pulse.rate;
    const depth = c.createGain();
    depth.gain.value = o.pulse.level / 2;
    rate.connect(depth);
    depth.connect(amp.gain);
    osc.connect(amp);
    amp.connect(out);
    nodes.push(osc, rate);
  }
  for (const n of nodes) n.start(t);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  if (o.drips) {
    // Water drips in the dark, every few seconds, with a short echo.
    const echo = c.createDelay(1);
    echo.delayTime.value = 0.23;
    const fb = c.createGain();
    fb.gain.value = 0.3;
    echo.connect(fb);
    fb.connect(echo);
    echo.connect(out);
    const drip = () => {
      if (stopped) return;
      if (!hidden()) {
        safe(() => {
          const at = c.currentTime + 0.05;
          const freq = 900 + Math.random() * 700;
          tone(c, out, at, { freq, to: freq * 0.55, a: 0.003, d: 0.12, peak: 0.08 });
          tone(c, echo, at, { freq, to: freq * 0.55, a: 0.003, d: 0.12, peak: 0.05 });
        });
      }
      timer = setTimeout(drip, 3000 + Math.random() * 6000);
    };
    timer = setTimeout(drip, 2000);
  }
  return (at: number) => {
    stopped = true;
    clearTimeout(timer);
    for (const n of nodes) safe(() => n.stop(at));
  };
}

const MUSIC: Record<MusicTrack, Music> = {
  lobby: (c, out) => drone(c, out, {
    notes: [[55, "sawtooth", 0.12], [82.5, "triangle", 0.18], [110.3, "sine", 0.08]],
    cutoff: 380, sweep: 220, sweepHz: 0.05, drips: true,
  }),
  game: (c, out) => drone(c, out, {
    notes: [[65.4, "triangle", 0.2], [98, "sine", 0.14], [130.8, "sine", 0.05]],
    cutoff: 320, sweep: 120, sweepHz: 0.04,
  }),
  tense: (c, out) => drone(c, out, {
    notes: [[61.7, "sawtooth", 0.1], [92.5, "triangle", 0.14], [130.8, "sine", 0.05]],
    cutoff: 650, sweep: 200, sweepHz: 0.09, pulse: { freq: 49, rate: 1.1, level: 0.2 },
  }),
};
