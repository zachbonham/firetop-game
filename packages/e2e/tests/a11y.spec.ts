import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { applyAction, createGame, playerView } from "@firetop/engine";

/**
 * axe-core checks (WCAG 2.0/2.1, levels A and AA) on each page and the main in-game states,
 * at phone and desktop sizes (the "phone" and "desktop" projects in playwright.config.ts).
 */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function expectNoViolations(page: Page) {
  // Let entrance animations (cards fade in) finish, or axe measures contrast mid-fade.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map((n) => n.target.join(" ")),
  }));
  expect(summary, "axe violations").toEqual([]);
}

// The "Where to?" list is off by default (Settings); turn it on so its markup is checked too.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("firetop.prefs", JSON.stringify({ whereTo: true })));
});

const SEATS = [
  { id: "p1", name: "Ann", archetype: "warrior", bot: false },
  { id: "p2", name: "Bo", archetype: "lucky", bot: true },
] as const;

/**
 * A seed whose first roll lets Ann (the first player) step into a room, so the test can open a
 * room card. Found with the engine itself, so it keeps working when the rules change.
 */
function seedWithRoomOnFirstRoll(): { seed: number; to: string } {
  for (let seed = 1; seed < 2000; seed++) {
    const state = createGame({ seed, players: SEATS.map(({ id, name, archetype }) => ({ id, name, archetype })) });
    if (state.players[state.currentIndex]?.id !== "p1") continue;
    const r = applyAction(state, "p1", { type: "roll" });
    if (!r.ok) continue;
    const to = playerView(r.state, "p1").me?.moveOptions.map((o) => o.to).find((id) => /^r\d+\.\d+$/.test(id));
    if (to) return { seed, to };
  }
  throw new Error("no seed lets the first player reach a room on the first roll");
}

test.describe("online", () => {
  test("lobby", async ({ page }) => {
    await page.goto("/online");
    await expect(page.getByRole("heading", { name: "New game" })).toBeVisible();
    await expectNoViolations(page);
  });

  test("join page", async ({ page, request }) => {
    const res = await request.post("/api/games", {
      data: { seats: [{ name: "Ann", archetype: "warrior", bot: false }, { open: true }] },
    });
    expect(res.ok()).toBe(true);
    const { invite } = (await res.json()) as { invite: { url: string } };
    await page.goto(invite.url);
    await expect(page.getByRole("heading", { name: "Join the game" })).toBeVisible();
    await expectNoViolations(page);
  });

  test("play page: load and move phase", async ({ page, request }) => {
    const res = await request.post("/api/games", {
      data: { seats: [{ name: "Ann", archetype: "warrior", bot: false }, { name: "Bo", archetype: "lucky", bot: true }] },
    });
    expect(res.ok()).toBe(true);
    const { seatLinks } = (await res.json()) as { seatLinks: { url: string }[] };
    await page.goto(seatLinks[0]!.url);
    const roll = page.getByRole("button", { name: /Roll/ });
    await expect(roll).toBeVisible();
    await expectNoViolations(page);

    await roll.click();
    await expect(page.getByRole("heading", { name: "Where to?" })).toBeVisible();
    await expectNoViolations(page);

    // The Pack and Players tabs, then the Settings dialog
    const handle = page.locator(".sheet-handle");
    if (await handle.isVisible()) await handle.click(); // phones: the tabs live in the bottom sheet
    await page.getByRole("tab", { name: "Pack" }).click();
    await expect(page.getByRole("heading", { name: "Pack" })).toBeVisible();
    await expectNoViolations(page);
    await page.getByRole("tab", { name: "Players" }).click();
    await expectNoViolations(page);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectNoViolations(page);
  });
});

test.describe("local test board", () => {
  test("setup, move phase and a room card", async ({ page }) => {
    const { seed, to } = seedWithRoomOnFirstRoll();
    await page.goto("/local");
    await expect(page.getByRole("button", { name: "Start game" })).toBeVisible();
    await expectNoViolations(page);

    await page.getByLabel("Seed").fill(String(seed));
    await page.getByRole("button", { name: "Start game" }).click();
    const roll = page.getByRole("button", { name: /Roll/ });
    await expect(roll).toBeVisible();
    await expectNoViolations(page);

    await roll.click();
    await expect(page.getByRole("heading", { name: "Where to?" })).toBeVisible();
    await expectNoViolations(page);

    await page.locator(`[data-node="${to}"]`).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectNoViolations(page);
    await page.getByRole("button", { name: "Continue" }).click();
    // Focus goes back to the square that was tapped, which is no longer a target.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expectNoViolations(page);

    // Sound is off by default: nothing has been synthesized, and the context was never made.
    const audio = () => page.evaluate(() => (window as unknown as { __firetopAudio: { played: string[]; graph: boolean } }).__firetopAudio);
    expect(await audio()).toMatchObject({ played: [], graph: false });

    // The Settings Sound controls: a switch, two labelled sliders (disabled while off), a test button.
    await page.getByRole("button", { name: "Settings" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Sound" })).toBeVisible();
    const music = dialog.getByRole("slider", { name: "Music volume" });
    const effects = dialog.getByRole("slider", { name: "Effects volume" });
    await expect(music).toBeDisabled();
    await expect(effects).toBeDisabled();
    await expectNoViolations(page);
    await dialog.getByRole("switch", { name: "Sound" }).click();
    await expect(dialog.getByRole("switch", { name: "Sound" })).toHaveAttribute("aria-checked", "true");
    await expect(music).toBeEnabled();
    await music.fill("20");
    await expect(music).toHaveAttribute("aria-valuetext", "20%");
    await expectNoViolations(page);
    await dialog.getByRole("button", { name: "Play a test sound" }).click();
    expect(await audio()).toMatchObject({ graph: true });
    expect((await audio()).played).toContain("yourTurn");
    await dialog.getByRole("button", { name: "Done" }).click();

    // The top-bar button mutes and unmutes.
    const on = page.getByRole("button", { name: "Sound on" });
    await expect(on).toHaveAttribute("aria-pressed", "true");
    await on.click();
    const off = page.getByRole("button", { name: "Sound off" });
    await expect(off).toHaveAttribute("aria-pressed", "false");
  });

  test("help dialog", async ({ page }) => {
    await page.goto("/local");
    await page.getByRole("button", { name: "Start game" }).click();
    await page.getByRole("button", { name: "?", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectNoViolations(page);
  });
});
