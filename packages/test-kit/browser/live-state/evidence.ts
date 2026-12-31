import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { suite } from "./config.ts"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Page } from "@playwright/test"

const folder = fileURLToPath(new URL(`../../../../docs/evidence/${suite.evidenceDirectory}`, import.meta.url))
export const viewport = suite.viewport

export async function captureSynchronized(first: Page, second: Page) {
  await mkdir(folder, { recursive: true })
  const captures = await Promise.all([first, second].map((page) => page.screenshot({ animations: defaults.rendering.animations, scale: defaults.rendering.cssScale })))
  const proof = await first.context().newPage()
  try {
    await proof.setViewportSize({ width: viewport.width, height: viewport.height * captures.length })
    await proof.setContent(`<body style="margin:0">${captures.map((buffer) =>
      `<img style="display:block" alt="" src="data:image/png;base64,${buffer.toString("base64")}">`).join("")}</body>`)
    await proof.screenshot({ path: join(folder, "synchronized-desks.png"), scale: defaults.rendering.cssScale })
  } finally {
    await proof.close()
  }
}

export function captureRecovered(page: Page) {
  return page.screenshot({ path: join(folder, "recovered-desk.png"), animations: defaults.rendering.animations, scale: defaults.rendering.cssScale })
}
