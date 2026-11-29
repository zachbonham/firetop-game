import { describe, expect, it } from "vitest";
import { CHANGELOG } from "../src/changelog.js";

describe("changelog", () => {
  it("has entries", () => {
    expect(CHANGELOG.length).toBeGreaterThan(0);
  });

  it("uses real YYYY-MM-DD dates", () => {
    for (const e of CHANGELOG) {
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${e.date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(e.date);
    }
  });

  it("is sorted newest first", () => {
    const dates = CHANGELOG.map((e) => e.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("has no empty titles, items or duplicate entries", () => {
    const keys = new Set<string>();
    for (const e of CHANGELOG) {
      expect(e.title.trim()).not.toBe("");
      expect(e.items.length).toBeGreaterThan(0);
      for (const t of e.items) expect(t.trim()).not.toBe("");
      const key = `${e.date} ${e.title}`;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
    }
  });
});
