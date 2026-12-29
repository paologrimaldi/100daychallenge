import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const chromium = "/opt/pw-browsers/chromium";
const proxy = process.env.HTTPS_PROXY;

/** Walks through the built app the way people do. First: npx playwright install chromium */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 2,
  fullyParallel: true,
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 390, height: 844 },
    timezoneId: "America/Guatemala",
    // The drawing is covered by its own pictures; without motion these tests stay quick.
    contextOptions: { reducedMotion: "reduce" },
    launchOptions: {
      ...(existsSync(chromium) && { executablePath: chromium }),
      ...(proxy && { proxy: { server: proxy, bypass: "localhost" } }),
      // Without a graphics card the living road only slows a test down; the still picture takes its place.
      args: ["--disable-3d-apis"],
    },
  },
  webServer: { command: "npm run migrate && npm run build && npx vite preview --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: true, timeout: 120_000 },
});
