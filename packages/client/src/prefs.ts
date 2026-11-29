/**
 * Per-device display and help preferences (docs/ui-system.md 5.4), kept in localStorage.
 * Gameplay settings (fleeBelow, autoLuck) are not here: they live on the server per seat.
 */
import { useCallback, useSyncExternalStore } from "react";

export interface Prefs {
  textSize: 100 | 125 | 150;
  highContrast: boolean;
  reduceMotion: "system" | "on" | "off";
  shortcuts: boolean;
  /** Show the "Where to?" list of reachable squares under the actions. */
  whereTo: boolean;
  /** Sound effects and music (docs/audio.md). Off until the player turns it on. */
  sound: boolean;
  /** Music volume, 0-100. */
  musicVolume: number;
  /** Effects volume, 0-100. */
  effectsVolume: number;
}

export const DEFAULT_PREFS: Prefs = Object.freeze({
  textSize: 100,
  highContrast: false,
  reduceMotion: "system",
  shortcuts: true,
  whereTo: false,
  sound: false,
  musicVolume: 40,
  effectsVolume: 70,
}) as Prefs;

function isVolume(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100;
}

const KEY = "firetop.prefs";
/** Fired on window after a save, so every mounted usePrefs() re-reads. */
const EVENT = "firetop:prefs";

const TEXT_SIZES: readonly Prefs["textSize"][] = [100, 125, 150];
const MOTION: readonly Prefs["reduceMotion"][] = ["system", "on", "off"];

/** Keeps each known field that has a valid value; everything else falls back to the default. */
export function validatePrefs(raw: unknown): Prefs {
  const p: Prefs = { ...DEFAULT_PREFS };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return p;
  const r = raw as Record<string, unknown>;
  if (TEXT_SIZES.includes(r.textSize as Prefs["textSize"])) p.textSize = r.textSize as Prefs["textSize"];
  if (MOTION.includes(r.reduceMotion as Prefs["reduceMotion"])) p.reduceMotion = r.reduceMotion as Prefs["reduceMotion"];
  if (typeof r.highContrast === "boolean") p.highContrast = r.highContrast;
  if (typeof r.shortcuts === "boolean") p.shortcuts = r.shortcuts;
  if (typeof r.whereTo === "boolean") p.whereTo = r.whereTo;
  if (typeof r.sound === "boolean") p.sound = r.sound;
  if (isVolume(r.musicVolume)) p.musicVolume = r.musicVolume;
  if (isVolume(r.effectsVolume)) p.effectsVolume = r.effectsVolume;
  return p;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // e.g. storage blocked
  }
}

export function loadPrefs(): Prefs {
  try {
    const raw = storage()?.getItem(KEY);
    return validatePrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(p: Prefs): void {
  const clean = validatePrefs(p);
  try {
    storage()?.setItem(KEY, JSON.stringify(clean));
  } catch {
    /* quota or blocked: the prefs still apply for this page */
  }
  cache = clean;
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new Event(EVENT));
  }
}

export function applyPrefs(p: Prefs): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.fontSize = `${p.textSize}%`;
  root.classList.toggle("hc-board", p.highContrast);
  root.classList.toggle("reduce-motion", p.reduceMotion === "on");
  root.classList.toggle("allow-motion", p.reduceMotion === "off");
}

/** Current prefs: the last saved in this page, else what's stored. */
let cache: Prefs | null = null;
function current(): Prefs {
  return (cache ??= loadPrefs());
}

export function prefersReducedMotion(): boolean {
  const mode = current().reduceMotion;
  if (mode === "on") return true;
  if (mode === "off") return false;
  try {
    return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function shortcutsEnabled(): boolean {
  return current().shortcuts;
}

/** The audio prefs, for audio.ts (which keeps no React state). */
export function soundPrefs(): Pick<Prefs, "sound" | "musicVolume" | "effectsVolume"> {
  const { sound, musicVolume, effectsVolume } = current();
  return { sound, musicVolume, effectsVolume };
}

export function whereToEnabled(): boolean {
  return current().whereTo;
}

/** For tests: forget the in-memory copy so the next read goes to storage. */
export function resetPrefsCache(): void {
  cache = null;
}

function subscribe(onChange: () => void): () => void {
  const onLocal = () => onChange();
  // Another tab saved: re-read storage and re-apply here too.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && e.key !== KEY) return;
    cache = loadPrefs();
    applyPrefs(cache);
    onChange();
  };
  window.addEventListener(EVENT, onLocal);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onLocal);
    window.removeEventListener("storage", onStorage);
  };
}

/** Prefs as React state. Updating saves, applies, and re-renders every other usePrefs(). */
export function usePrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const prefs = useSyncExternalStore(subscribe, current, current);
  const update = useCallback((patch: Partial<Prefs>) => {
    const next = validatePrefs({ ...current(), ...patch });
    applyPrefs(next);
    savePrefs(next);
  }, []);
  return [prefs, update];
}
