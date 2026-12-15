import { expect } from "@playwright/test"
import { pane, test } from "./fixture.ts"
import { deskReady, markNumbers, observeFrames } from "./instrumentation.ts"

// Chrome's automation default switches the back/forward cache off, and the restore is the thing under test.
test.use({ launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] } })

test("verifies a fresh frame document after the desk is restored from the back/forward cache", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const a = pane(page, "a")
  await expect.poll(() => markNumbers(a.frame.locator("html"))).toEqual(["1"])
  const readyBefore = await deskReady(page, "a")
  const first = readyBefore.at(-1)
  if (!first) throw new Error("Missing frame ready")

  await page.goto(fixture.bundleUrl("old/details.html"))
  // A restored page fires no load event, so the navigation is complete once it commits.
  await page.goBack({ waitUntil: "commit" })
  await expect(page.getByTestId("html-viewer")).toBeVisible()
  expect(await page.evaluate(() => window.deskPageshows)).toEqual([false, true])

  // The restored document fires no iframe load, so only its own reload brings a document the desk can verify.
  await expect.poll(async () => (await deskReady(page, "a")).length).toBeGreaterThan(readyBefore.length)
  expect((await deskReady(page, "a")).at(-1)?.secret).not.toBe(first.secret)
})
