import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PREFS, applyPrefs, loadPrefs, prefersReducedMotion, resetPrefsCache, savePrefs,
  shortcutsEnabled, soundPrefs, whereToEnabled, type Prefs,
} from "../src/prefs.js";

const store = new Map<string, string>();
let systemReduce = false;
const events: string[] = [];

function makeClassList() {
  const set = new Set<string>();
  return {
    set,
    toggle(name: string, on?: boolean) {
      const want = on ?? !set.has(name);
      if (want) set.add(name); else set.delete(name);
      return want;
    },
  };
}
const classList = makeClassList();
const style = { fontSize: "" };

const g = globalThis as Record<string, unknown>;
g.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
};
g.matchMedia = (q: string) => ({ matches: q === "(prefers-reduced-motion: reduce)" && systemReduce });
g.document = { documentElement: { style, classList } };
g.window = { dispatchEvent: (e: Event) => { events.push(e.type); return true; } };

const KEY = "firetop.prefs";

beforeEach(() => {
  store.clear();
  events.length = 0;
  systemReduce = false;
  resetPrefsCache();
});

describe("prefs storage", () => {
  it("defaults when nothing is stored", () => {
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.whereTo).toBe(false);
  });

  it("round-trips a save", () => {
    const p: Prefs = {
      textSize: 150, highContrast: true, reduceMotion: "on", shortcuts: false, whereTo: true,
      sound: true, musicVolume: 0, effectsVolume: 100,
    };
    savePrefs(p);
    expect(JSON.parse(store.get(KEY)!)).toEqual(p);
    resetPrefsCache();
    expect(loadPrefs()).toEqual(p);
    expect(events).toContain("firetop:prefs");
  });

  it("falls back to defaults on bad JSON or a non-object", () => {
    for (const raw of ["{not json", "null", "42", '"x"', "[1,2]"]) {
      store.set(KEY, raw);
      expect(loadPrefs()).toEqual(DEFAULT_PREFS);
    }
  });

  it("keeps good fields and drops bad values", () => {
    store.set(KEY, JSON.stringify({ textSize: 175, highContrast: "yes", reduceMotion: "off", shortcuts: 0, whereTo: true, extra: 1 }));
    expect(loadPrefs()).toEqual({ ...DEFAULT_PREFS, reduceMotion: "off", whereTo: true });
    store.set(KEY, JSON.stringify({ textSize: "125", reduceMotion: "never", whereTo: "on" }));
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
    store.set(KEY, JSON.stringify({ textSize: 125 }));
    expect(loadPrefs().textSize).toBe(125);
  });

  it("does not hand out the defaults object itself", () => {
    const p = loadPrefs();
    p.shortcuts = false;
    expect(DEFAULT_PREFS.shortcuts).toBe(true);
  });
});

describe("prefersReducedMotion", () => {
  it("follows the system in System mode", () => {
    savePrefs({ ...DEFAULT_PREFS, reduceMotion: "system" });
    expect(prefersReducedMotion()).toBe(false);
    systemReduce = true;
    expect(prefersReducedMotion()).toBe(true);
  });
  it("On always reduces, Off never does", () => {
    systemReduce = true;
    savePrefs({ ...DEFAULT_PREFS, reduceMotion: "off" });
    expect(prefersReducedMotion()).toBe(false);
    systemReduce = false;
    savePrefs({ ...DEFAULT_PREFS, reduceMotion: "on" });
    expect(prefersReducedMotion()).toBe(true);
  });
  it("reads the stored pref on first use", () => {
    store.set(KEY, JSON.stringify({ reduceMotion: "on" }));
    expect(prefersReducedMotion()).toBe(true);
  });
});

describe("feature switches", () => {
  it("shortcuts and the Where to? list follow the saved prefs", () => {
    expect(shortcutsEnabled()).toBe(true);
    expect(whereToEnabled()).toBe(false);
    savePrefs({ ...DEFAULT_PREFS, shortcuts: false, whereTo: true });
    expect(shortcutsEnabled()).toBe(false);
    expect(whereToEnabled()).toBe(true);
  });
});

describe("sound prefs", () => {
  it("are off by default, with music quieter than effects", () => {
    expect(DEFAULT_PREFS.sound).toBe(false);
    expect(DEFAULT_PREFS.musicVolume).toBe(40);
    expect(DEFAULT_PREFS.effectsVolume).toBe(70);
    expect(soundPrefs()).toEqual({ sound: false, musicVolume: 40, effectsVolume: 70 });
  });
  it("keep whole-number volumes from 0 to 100 and drop anything else", () => {
    store.set(KEY, JSON.stringify({ sound: true, musicVolume: 0, effectsVolume: 100 }));
    expect(loadPrefs()).toMatchObject({ sound: true, musicVolume: 0, effectsVolume: 100 });
    for (const bad of [-1, 101, 12.5, "50", null, Number.NaN]) {
      store.set(KEY, JSON.stringify({ sound: "on", musicVolume: bad, effectsVolume: bad }));
      expect(loadPrefs()).toMatchObject({ sound: false, musicVolume: 40, effectsVolume: 70 });
    }
  });
  it("soundPrefs follows a save", () => {
    savePrefs({ ...DEFAULT_PREFS, sound: true, musicVolume: 10, effectsVolume: 55 });
    expect(soundPrefs()).toEqual({ sound: true, musicVolume: 10, effectsVolume: 55 });
  });
});

describe("applyPrefs", () => {
  it("sets the root font size and the classes", () => {
    applyPrefs({ ...DEFAULT_PREFS, textSize: 125, highContrast: true, reduceMotion: "on" });
    expect(style.fontSize).toBe("125%");
    expect([...classList.set].sort()).toEqual(["hc-board", "reduce-motion"]);
    applyPrefs({ ...DEFAULT_PREFS, reduceMotion: "off" });
    expect(style.fontSize).toBe("100%");
    expect([...classList.set]).toEqual(["allow-motion"]);
    applyPrefs(DEFAULT_PREFS);
    expect(classList.set.size).toBe(0);
  });
});
