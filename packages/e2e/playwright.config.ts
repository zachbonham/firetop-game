import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * Accessibility checks (npm run test:a11y). Runs against the production setup: the built client
 * served by the game server (FIRETOP_CLIENT_DIR), so /online, /local and /play/<id> all work
 * from one origin. The server gets a throwaway database.
 */
const PORT = Number(process.env.FIRETOP_E2E_PORT ?? 3210);
const root = join(import.meta.dirname, "..", "..");

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone", use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: "npm run build -w @firetop/client && npm start -w @firetop/server",
    cwd: root,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: String(PORT),
      HOST: "127.0.0.1",
      FIRETOP_CLIENT_DIR: join(root, "packages", "client", "dist"),
      FIRETOP_DB: join(tmpdir(), `firetop-e2e-${Date.now()}.db`),
    },
  },
});
