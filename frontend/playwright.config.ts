import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "https://pharma-sap.pages.dev";

export default defineConfig({
  testDir: "./e2e",
  timeout: 150_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 1,
  use: {
    baseURL,
    locale: "en-US",
    trace: "on-first-retry",
    ...devices["Desktop Chrome"],
  },
});
