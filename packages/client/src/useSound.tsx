import { useEffect, useRef } from "react";
import type { PlayerView } from "@firetop/engine";
import { configureAudio, installAudio, play, setMusic, unlockAudio } from "./audio.js";
import { usePrefs, type Prefs } from "./prefs.js";
import { soundCues, type CueOptions, type MusicTrack } from "./soundCues.js";
import "./audio.css";

/** Keeps the audio engine in step with the saved prefs. Every page calls it (through useMusic). */
function useAudioPrefs() {
  const [prefs] = usePrefs();
  useEffect(() => {
    installAudio();
    configureAudio({ enabled: prefs.sound, music: prefs.musicVolume, effects: prefs.effectsVolume });
  }, [prefs.sound, prefs.musicVolume, prefs.effectsVolume]);
}

/** The music for this page (crossfades from the last one). */
export function useMusic(track: MusicTrack | null) {
  useAudioPrefs();
  useEffect(() => {
    setMusic(track);
  }, [track]);
  useEffect(() => () => setMusic(null), []);
}

/**
 * Plays the cues for each new view (soundCues.ts): nothing for the first one, so opening a
 * page is silent.
 */
export function useViewCues(view: PlayerView | null | undefined, opts: { abandoned?: boolean } = {}) {
  const prev = useRef<{ view: PlayerView; abandoned: boolean } | null>(null);
  const abandoned = !!opts.abandoned;
  useEffect(() => {
    if (!view) return;
    const before = prev.current;
    prev.current = { view, abandoned };
    if (!before) return;
    if (before.view === view && before.abandoned === abandoned) return;
    const o: CueOptions = { wasAbandoned: before.abandoned, abandoned };
    const cues = soundCues(before.view, view, o);
    if (cues.length) play(cues);
  }, [view, abandoned]);
}

/**
 * Turn sound on or off from a click. Configures the engine right away, inside the gesture, so
 * browsers that only start audio from a user action (Safari) let it start.
 */
export function setSound(on: boolean, prefs: Prefs, setPrefs: (p: Partial<Prefs>) => void) {
  setPrefs({ sound: on });
  configureAudio({ enabled: on, music: prefs.musicVolume, effects: prefs.effectsVolume });
  if (on) {
    unlockAudio();
    play("uiClick");
  }
}

/** The top-bar mute button: toggles the Sound pref. */
export function SoundButton() {
  const [prefs, setPrefs] = usePrefs();
  const on = prefs.sound;
  return (
    <button
      type="button"
      className="sound-toggle"
      aria-pressed={on}
      aria-label={on ? "Sound on" : "Sound off"}
      title={on ? "Sound on (press to mute)" : "Sound off (press to turn on)"}
      onClick={() => setSound(!on, prefs, setPrefs)}
    >
      <span aria-hidden="true">{on ? "🔊" : "🔇"}</span>
    </button>
  );
}
