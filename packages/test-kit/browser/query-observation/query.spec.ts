import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"

const evidence = fileURLToPath(new URL("../../../../docs/evidence/issue-32/stored-query-results.png", import.meta.url))
const filters = new URLSearchParams({
  text: "kartya", outcome: "accepted", from: "2026-01-03T12:00:00.000Z", to: "2026-01-03T12:00:00.000Z",
})

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })

test("opens both stored reviews and intersects all decision filters through the real HTTP handlers", async ({ page }) => {
  const service = await startService("apps/server/test/queries/serve.ts")
  try {
    const line = service.line
    if (typeof line !== "object" || line === null || !("url" in line) || typeof line.url !== "string") {
      throw new Error(`Missing query service URL: ${JSON.stringify(line)}`)
    }
    const { url } = line
    for (const name of ["index.html", "app.js"]) {
      const path = fileURLToPath(new URL(name, import.meta.url))
      await page.route(`${url}/probe/${name}*`, (route) => route.fulfill({ path }))
    }
    await page.goto(`${url}/probe/index.html?${filters.toString()}`)
    await expect(page.getByRole("status").first()).toHaveText("5 stored reviews · 3 stored decisions")
    await expect(page.locator("#waiting-rows summary")).toHaveText(["review-earlier", "review-other-pending", "review-pending"])
    await expect(page.locator("#decided-rows summary")).toHaveText(["review-decided", "review-other-issue"])

    await page.getByText("review-pending", { exact: true }).click()
    const pending = page.locator('[data-review="review-pending"]')
    await expect(pending.locator('[data-field="status"]')).toHaveText("waiting-user")
    await expect(pending.locator('[data-field="comment"]')).toHaveText("Miért került lejjebb?")
    await page.getByText("review-decided", { exact: true }).click()
    const decided = page.locator('[data-review="review-decided"]')
    await expect(decided.locator('[data-field="status"]')).toHaveText("decided")
    await expect(decided.locator('[data-field="decision"]')).toHaveText("decision-match")
    await expect(decided.locator('[data-field="outcome"]')).toHaveText("accepted")
    await expect(decided.locator('[data-field="option"]')).toHaveText("b")
    await expect(decided.locator('[data-field="note"]')).toHaveText("Mehet.")

    await page.getByRole("link", { name: "SHOP-101" }).click()
    await expect(page.locator("#result-count")).toHaveText("1 result")
    await expect(page.locator("#results li")).toHaveCount(1)
    await expect(page.locator("#results li")).toHaveAttribute("data-decision", "decision-match")
    await expect(page.locator("#results li dd")).toHaveText([
      "Kártya elrendezése", "accepted", "Kiemelés", "Mehet.", "2026-01-03T12:00:00.000Z",
    ])
    await page.screenshot({ path: evidence })

    await page.getByRole("link", { name: "SHOP-MISSING" }).click()
    await expect(page.locator('#filters [data-field="issue"]')).toHaveText("SHOP-MISSING")
    await expect(page.locator("#result-count")).toHaveText("0 results")
    await expect(page.locator("#results li")).toHaveCount(0)
  } finally {
    await service.stop()
  }
})
