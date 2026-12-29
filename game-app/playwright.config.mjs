import { defineConfig } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  testDir: path.join(here, "../web/test"),
  testMatch: [
    "play-e2e.test.mjs", "play-keyboard.test.mjs", "play-save.test.mjs",
    "play-branches.test.mjs", "play-fuzz.test.mjs", "arcade-keyboard.test.mjs", "arcade-playthrough.test.mjs",
  ],
  outputDir: path.join(here, "test-results/playwright"),
  timeout: 300_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ["list"],
    ["json", { outputFile: path.join(here, "test-results/playwright-report.json") }],
    ["html", { outputFolder: path.join(here, "test-results/html"), open: "never" }],
  ],
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: "chromium",
    headless: true,
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 1,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "off",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4173",
    cwd: here,
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});