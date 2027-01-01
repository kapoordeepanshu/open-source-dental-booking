import { defineConfig, devices } from "@playwright/test";
import { settings } from "./tests/e2e/settings";

// By default this builds the app and runs it on the local demo stack. Set
// E2E_BASE_URL to test an app that is already running on a real Supabase stack.
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  workers: process.env.CI ? 2 : 5,
  fullyParallel: true,
  retries: 0,
  reporter: [["list"]],
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: settings.baseUrl,
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /screens/ },
    { name: "phone", use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 }, hasTouch: true }, testMatch: /screens|patient/ },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 }, hasTouch: true }, testMatch: /screens/ },
    { name: "wide", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, testMatch: /screens/ },
  ],
  webServer: [
    {
      command: "node tests/e2e/fake-resend.mjs",
      url: settings.resendUrl,
      env: { FAKE_RESEND_PORT: new URL(settings.resendUrl).port },
      reuseExistingServer: !process.env.CI,
    },
    ...(process.env.E2E_BASE_URL
      ? []
      : [
          {
            command: "node scripts/local/demo.mjs --reset --production",
            url: settings.baseUrl,
            timeout: 180_000,
            gracefulShutdown: { signal: "SIGTERM" as const, timeout: 5_000 },
            env: {
              PORT: new URL(settings.baseUrl).port,
              DEMO_DIR: ".demo-e2e",
              DEMO_RESEND_API_KEY: "re_test",
              DEMO_EMAIL_FROM: "Clinic <bookings@clinic.example>",
              RESEND_BASE_URL: settings.resendUrl,
              RESEND_WEBHOOK_SECRET: settings.webhookSecret,
            },
          },
        ]),
  ],
});
