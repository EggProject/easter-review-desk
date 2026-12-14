import { tmpdir } from "node:os"
import { join } from "node:path"
import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./browser",
  outputDir: join(tmpdir(), "review-desk-browser"),
  snapshotPathTemplate: "goldens/{testFileDir}/{arg}{ext}",
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    browserName: "chromium",
    headless: false,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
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
