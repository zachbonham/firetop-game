import { beforeEach, describe, expect, it } from "vitest";
import { lastPlayer, parseJoinUrl, parsePlayUrl, rememberPlayer, saveSeat, timeLeft } from "../src/online/tokens.js";

const TOKEN = "48ujbPS3cxe8IJsdqDx79XYNhtx5UbQzsvqwTdz2L98";

describe("invite links", () => {
  it("reads the game id and the seat token from the fragment", () => {
    expect(parsePlayUrl("/play/qXOSoUWnE70o", `#${TOKEN}`)).toEqual({ gameId: "qXOSoUWnE70o", token: TOKEN });
    expect(parsePlayUrl("/play/qXOSoUWnE70o/", "")).toEqual({ gameId: "qXOSoUWnE70o", token: null });
  });
  it("ignores junk", () => {
    expect(parsePlayUrl("/play/", "")).toBeNull();
    expect(parsePlayUrl("/play/a/b", "")).toBeNull();
    expect(parsePlayUrl("/play/bad id!", "")).toBeNull();
    expect(parsePlayUrl("/play/abc", "#short")).toEqual({ gameId: "abc", token: null });
    expect(parsePlayUrl("/play/abc", "#<script>")).toEqual({ gameId: "abc", token: null });
  });
});

describe("the game's invite link", () => {
  it("reads the game id and the invite token from the fragment", () => {
    expect(parseJoinUrl("/join/qXOSoUWnE70o", `#${TOKEN}`)).toEqual({ gameId: "qXOSoUWnE70o", invite: TOKEN });
    expect(parseJoinUrl("/join/qXOSoUWnE70o/", "")).toEqual({ gameId: "qXOSoUWnE70o", invite: null });
  });
  it("ignores junk", () => {
    expect(parseJoinUrl("/play/abc", `#${TOKEN}`)).toBeNull();
    expect(parseJoinUrl("/join/a/b", "")).toBeNull();
    expect(parseJoinUrl("/join/abc", "#<script>")).toEqual({ gameId: "abc", invite: null });
  });
});

describe("turn countdown", () => {
  const now = Date.parse("2026-11-15T12:00:00Z");
  const at = (ms: number) => new Date(now + ms).toISOString();
  it("reads naturally", () => {
    expect(timeLeft(at(24 * 3600_000), now)).toBe("in 1d 0h");
    expect(timeLeft(at(3 * 24 * 3600_000 - 60_000), now)).toBe("in 2d 23h");
    expect(timeLeft(at(90 * 60_000), now)).toBe("in 1h 30m");
    expect(timeLeft(at(30_000), now)).toBe("in 1m");
    expect(timeLeft(at(-1000), now)).toBe("overdue");
  });
});

describe("the last player on this device", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      get length() { return store.size; },
    } as Storage;
  });
  it("is nobody on a fresh device", () => {
    expect(lastPlayer()).toBeNull();
  });
  it("remembers the name and hero used last, and skips blank names", () => {
    rememberPlayer("  Zed ", "lucky");
    rememberPlayer("   ", "warrior");
    expect(lastPlayer()).toEqual({ name: "Zed", archetype: "lucky" });
  });
  it("falls back to the newest saved seat's name for older games", () => {
    saveSeat("g1", TOKEN, "Ann");
    expect(lastPlayer()).toEqual({ name: "Ann" });
  });
  it("ignores a corrupt or unknown hero", () => {
    localStorage.setItem("firetop.online.me", JSON.stringify({ name: "Bo", archetype: "dragon" }));
    expect(lastPlayer()).toEqual({ name: "Bo" });
    localStorage.setItem("firetop.online.me", "{not json");
    expect(lastPlayer()).toBeNull();
  });
});
