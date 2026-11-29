import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { RULES_VERSION } from "@firetop/engine";

/**
 * Every square you can move to must get the click when you tap its centre: nothing drawn on top
 * (a room's label, its emblem) may swallow it. Regression for a player report: on the desktop
 * board the path square from Room R6 towards the camp sits under R6's label, and tapping it
 * opened R6's card instead of moving.
 */

const fixture = fileURLToPath(new URL("../fixtures/target-under-room-label.json", import.meta.url));

/** For each move target on the board, what's under its centre. Returns the ones that lose the click. */
async function blockedTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const bad: string[] = [];
    for (const el of Array.from(document.querySelectorAll<SVGGElement>("svg.board [data-focus][data-node]"))) {
      const id = el.getAttribute("data-node")!;
      el.scrollIntoView({ block: "center", inline: "center" });
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const got = hit?.closest("[data-hit]")?.getAttribute("data-hit") ?? hit?.closest("[data-node]")?.getAttribute("data-node");
      if (got !== id) bad.push(`${id} (got ${got ?? hit?.tagName ?? "nothing"})`);
    }
    return bad;
  });
}

async function loadSave(page: Page, path: string) {
  await page.goto("/local");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Load saved game…" }).click();
  await (await chooser).setFiles(path);
}

test("tapping a square under a room's label moves there (reported game)", async ({ page }) => {
  const save = JSON.parse(readFileSync(fixture, "utf8")) as { rulesVersion: number };
  test.skip(save.rulesVersion !== RULES_VERSION, `the fixture was recorded under rules v${save.rulesVersion}`);
  await loadSave(page, fixture);
  const square = page.locator('svg.board [data-node="p:camp-r6.0"]');
  await expect(square).toBeVisible();
  expect(await blockedTargets(page)).toEqual([]);

  // Tap the square's centre like a player would (no Playwright actionability checks).
  await square.scrollIntoViewIfNeeded();
  const box = (await square.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Ann moved 1 square.").first()).toBeAttached();
});

test("every move target takes the click at its centre (fresh games)", async ({ page }) => {
  for (const seed of [3, 17, 42, 99]) {
    await page.goto("/local");
    await page.evaluate(() => localStorage.clear()); // the local board resumes its last game otherwise
    await page.reload();
    await page.getByLabel("Seed").fill(String(seed));
    await page.getByRole("button", { name: "Start game" }).click();
    const roll = page.getByRole("button", { name: /Roll/ });
    await roll.click();
    await expect(page.locator("svg.board [data-focus][data-node]").first()).toBeAttached();
    expect(await blockedTargets(page), `seed ${seed}`).toEqual([]);
  }
});
