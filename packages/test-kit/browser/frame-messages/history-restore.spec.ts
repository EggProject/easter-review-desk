import { rendered, matches as sameValue } from "@easter-review-desk/browser-harness/browser/rendered"
import { config } from "./config.ts"
import { expect } from "@playwright/test"
import { pane, test } from "./fixture.ts"
import { deskReady, markNumbers, observeFrames } from "./instrumentation.ts"

// Chrome's automation default switches the back/forward cache off, and the restore is the thing under test.
test.use({ launchOptions: { ignoreDefaultArgs: [config.historyExcludedArgument] } })

test("verifies a fresh frame document after the desk is restored from the back/forward cache", async ({ page, fixture }) => {
  await observeFrames(page)
  await fixture.open()
  const a = pane(page, "a")
  expect(await rendered(a.frame.locator("html"), () => markNumbers(a.frame.locator("html")), sameValue(["1"]))).toEqual(["1"])
  const readyBefore = await deskReady(page, "a")
  const first = readyBefore.at(-1)
  if (!first) throw new Error("Missing frame ready")

  await page.goto(fixture.bundleUrl("old/details.html"))
  // A restored page fires no load event, so the navigation is complete once it commits.
  await page.goBack({ waitUntil: "commit" })
  await expect(page.getByTestId("html-viewer")).toBeVisible()
  expect(await page.evaluate(() => window.deskPageshows)).toEqual([false, true])

  // The restored document fires no iframe load, so only its own reload brings a document the desk can verify.
  expect(await rendered(page, async () => (await deskReady(page, "a")).length, value => value > readyBefore.length)).toBeGreaterThan(readyBefore.length)
  const restored = (await deskReady(page, "a")).at(-1)
  if (!restored) throw new Error("Missing restored frame ready")
  expect(restored.secret).not.toBe(first.secret)
  expect(await rendered(page, () => page.evaluate((reply) => window.deskTrace?.flatMap(({ side, data }) =>
    side === "a" && typeof data === "object" && data !== null && "desk" in data &&
      data.desk === "fixture-mark-numbers" && "reply" in data && data.reply === reply &&
      "numbers" in data ? [data.numbers] : []).at(-1), restored.token), sameValue(["1"]))).toEqual(["1"])
})
