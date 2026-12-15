import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Page } from "@playwright/test"

const folder = fileURLToPath(new URL("../../../../docs/evidence/issue-42/", import.meta.url))
export const viewport = { width: 1400, height: 440 }

export async function captureSynchronized(first: Page, second: Page) {
  await mkdir(folder, { recursive: true })
  const captures = await Promise.all([first, second].map((page) => page.screenshot({ animations: "disabled", scale: "css" })))
  const proof = await first.context().newPage()
  try {
    await proof.setViewportSize({ width: viewport.width, height: viewport.height * captures.length })
    await proof.setContent(`<body style="margin:0">${captures.map((buffer) =>
      `<img style="display:block" alt="" src="data:image/png;base64,${buffer.toString("base64")}">`).join("")}</body>`)
    await proof.screenshot({ path: join(folder, "synchronized-desks.png"), scale: "css" })
  } finally {
    await proof.close()
  }
}

export function captureRecovered(page: Page) {
  return page.screenshot({ path: join(folder, "recovered-desk.png"), animations: "disabled", scale: "css" })
}
