import { isFixture, type Fixture } from "./guards.ts"
import { expect, test as base, type Page } from "@playwright/test"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

export const test = base.extend<{ fixture: Fixture }>({
  fixture: async ({}, use) => {
    const service = await startService("apps/server/test/html/browser.ts")
    try {
      if (!isFixture(service.line)) throw new Error("Missing HTML fixture addresses and Desk review")
      await use(service.line)
    } finally {
      await service.stop()
    }
  },
})

export async function openDesk(page: Page, fixture: Fixture) {
  await page.goto(new URL(`/fixture/state/${fixture.targetId}`, fixture.desk).href)
  const response = page.waitForResponse(fixture.entry)
  await page.setContent(`<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Review Desk</title>
<style>
  body { margin: 0; color: #242424; background: #fafafa; font: 1rem/1.5 system-ui, sans-serif }
  main { max-width: 1280px; margin: auto; padding: 24px }
  nav { display: flex; align-items: center; justify-content: space-between }
  iframe { display: block; width: 100%; height: 70vh; border: 1px solid #d5d5d5; border-radius: 12px }
</style>
<main><nav><h1>Review Desk</h1><a href="${fixture.entry}" target="_blank" rel="noopener">Új fülön</a></nav>
<h2>Sample order review</h2>
<script>
  window.addEventListener("message", (event) => {
    if (event.origin !== "null" || event.data?.desk !== "ready" || typeof event.data.token !== "string") return;
    for (const frame of document.querySelectorAll("iframe")) {
      if (event.source === frame.contentWindow) frame.dataset.signal ??= event.data.token;
    }
  });
</script>
<iframe title="Cart preview" sandbox="allow-scripts allow-same-site-none-cookies" src="${fixture.entry}"></iframe></main></html>`)
  return { frame: page.frameLocator('[title="Cart preview"]'), response: await response }
}

export async function openTab(page: Page, entry: string) {
  const popup = page.waitForEvent("popup")
  const response = page.context().waitForEvent("response", { predicate: (response) => response.url() === entry })
  await page.getByRole("link", { name: "Új fülön" }).click()
  return { tab: await popup, response: await response }
}

export async function expectStoredReview(page: Page, fixture: Fixture) {
  const response = await page.request.get(new URL(`/fixture/state/${fixture.targetId}`, fixture.desk).href)
  expect(response.status(), "Independent Desk fixture read").toBe(200)
  const saved: unknown = await response.json()
  expect(saved, "Original Desk item and zero decisions").toEqual(expect.objectContaining({
    ...fixture.targetData, id: fixture.targetId, status: "waiting-user", decisions: [], decisionId: null,
    media: { files: [], pictures: [] },
    rounds: [expect.objectContaining({ ...fixture.targetData, n: 1, decisionId: null })],
  }))
  return saved
}
