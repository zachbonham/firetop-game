import { describe, expect, it } from "vitest";
import { audioDebug, configureAudio, installAudio, play, setMusic, unlockAudio } from "../src/audio.js";
import { CUES } from "../src/soundCues.js";

/** A stand-in for Web Audio that accepts any call: enough to build every sound's graph. */
function fakeNode(): unknown {
  const fn = () => node;
  const node: unknown = new Proxy(fn, {
    get: (_t, key) => {
      if (key === "then") return undefined; // not a promise
      if (key === "value") return 0;
      if (key === "state") return "running";
      if (key === "currentTime") return 1;
      if (key === "sampleRate") return 8000;
      if (key === "getChannelData") return () => new Float32Array(8000);
      if (key === "resume" || key === "suspend") return () => Promise.resolve();
      return node;
    },
    set: () => true,
    apply: () => node,
  });
  return node;
}

describe("audio engine", () => {
  it("never throws and stays silent without Web Audio or before a gesture", () => {
    expect(() => {
      installAudio();
      configureAudio({ enabled: true, music: 40, effects: 70 });
      setMusic("lobby");
      play("dice");
      unlockAudio();
      play(["step", "yourTurn"]);
      setMusic(null);
    }).not.toThrow();
    expect(audioDebug.played).toEqual([]);
    expect(audioDebug.skipped).toBe(3);
    expect(audioDebug.graph).toBe(false);
  });

  it("builds the graph and synthesizes every cue once Web Audio exists and sound is on", () => {
    const g = globalThis as Record<string, unknown>;
    g.window = { AudioContext: function AudioContext() { return fakeNode(); } };
    configureAudio({ enabled: false, music: 40, effects: 70 });
    play("dice");
    expect(audioDebug.played).toEqual([]);

    configureAudio({ enabled: true, music: 40, effects: 70 });
    unlockAudio();
    expect(audioDebug.graph).toBe(true);
    for (const cue of CUES) play(cue);
    expect(audioDebug.played).toEqual([...CUES]);

    setMusic("game");
    expect(audioDebug.track).toBe("game");
    setMusic("tense");
    expect(audioDebug.track).toBe("tense");
    configureAudio({ enabled: false, music: 40, effects: 70 });
    expect(audioDebug.track).toBe(null);
    delete g.window;
  });
});
