import { join } from "node:path"
import type { Page } from "@playwright/test"

export async function capture(page: Page, branch: string, side: "reference" | "result", name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].filter((image) => image.currentSrc !== "").map((image) => image.decode()))
  })
  return page.screenshot({
    path: join(import.meta.dirname, "../../../../../docs/evidence/issue-83", branch, side, name),
    animations: "disabled", scale: "device",
  })
}
