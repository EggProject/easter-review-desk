import { config } from "./src/config.ts"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: config.playwright.testDir,
  outputDir: join(tmpdir(), config.playwright.outputDirectoryName),
  snapshotPathTemplate: config.playwright.snapshotPathTemplate,
  retries: config.playwright.retries,
  workers: config.playwright.workers,
  reporter: [[config.playwright.reporter]],
  use: {
    browserName: "chromium",
    headless: false,
    ...config.browser,
    locale: "hu-HU",
    timezoneId: "Europe/Budapest",
  },
  expect: {
    toHaveScreenshot: {
      animations: "disabled",
      caret: "hide",
      maxDiffPixels: 0,
      scale: "device",
      threshold: 0,
    },
  },
})
