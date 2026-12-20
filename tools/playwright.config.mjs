import { defineConfig } from "@playwright/test";

const chromePath = process.env.CHROME_PATH;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/globalSetup.mjs",
  workers: 1,
  timeout: 30_000,
  retries: 0,
  outputDir: "./test-results",
  reporter: [["list"]],
  use: {
    browserName: "chromium",
    ...(chromePath ? { executablePath: chromePath } : { channel: "chrome" }),
    headless: true,
    viewport: { width: 1280, height: 680 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
