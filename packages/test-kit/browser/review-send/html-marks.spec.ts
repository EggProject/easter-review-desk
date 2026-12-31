import { join } from "node:path"
import { expect } from "@playwright/test"
import { archive } from "@easter-review-desk/test-fixtures/server/mcp/tools/review-send/samples"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { deskTest } from "../app-routes/harness.ts"
import { waitingBadge } from "../arrival-notification/desk.ts"
import { sendReview } from "./desk.ts"

const test = deskTest()

// Chromium 159 halves the viewport of an out-of-process iframe under an emulated
// deviceScaleFactor of 2 (crbug.com/590505184, microsoft/playwright#44446).
test.use({ deviceScaleFactor: 1 })

const prototype = `<!doctype html><meta charset="utf-8"><title>Fizetés</title>
<style>
  body { margin: 0; height: 100vh; display: grid; grid-template-rows: auto 1fr; font: 16px sans-serif }
  header { padding: 16px 24px }
  main { overflow: auto; padding: 24px }
  button { display: block; margin-top: 24px; padding: 12px 32px }
</style>
<header id="heading">Kosár</header>
<main><p>Két termék, 15 970 Ft</p><button id="pay">Fizetés</button></main>`

test("frames the whole element of an agent mark that review_send gives only a selector", async ({ deskUrl, page }, info) => {
  // The root of the mark layer is closed, and its changes reach no observer of the page.
  await page.addInitScript(() => {
    const attach: unknown = Object.getOwnPropertyDescriptor(Element.prototype, "attachShadow")?.value
    if (typeof attach !== "function") throw new Error("Missing attachShadow")
    Element.prototype.attachShadow = function (options) {
      const root: unknown = Reflect.apply(attach, this, [{ ...options, mode: "open" }])
      if (!(root instanceof ShadowRoot)) throw new Error("Missing shadow root")
      new MutationObserver(() => window.dispatchEvent(new Event("overlay-drawn"))).observe(root, { childList: true })
      return root
    }
  })
  // An open Desk reports the arrival that review_send waits for.
  await page.goto(deskUrl)
  await expect(waitingBadge(page)).toHaveText("0")
  const upload = join(info.outputPath("."), "prototype.zip")
  await archive(upload, [{ name: "index.html", bytes: new TextEncoder().encode(prototype) }])
  const mark = { sideId: "a", width: 1280, color: "red" }
  const { url } = await sendReview(deskUrl, {
    kind: "html", title: "Fizetés gomb", question: "Jó helyen van a gomb?", upload,
    html: { flavor: "prototype", widths: [1280], panes: [{ id: "a", label: "Kosár", folder: ".", entry: "index.html" }] },
    markers: [
      { ...mark, n: 1, note: "Ez a fejléc új.", anchor: { selector: "#heading" } },
      { ...mark, n: 2, note: "Ide került a gomb.", anchor: { selector: "#pay" } },
    ],
  })
  await page.goto(url)
  await expect(page.getByRole("listitem").filter({ hasText: "Ide került a gomb." })).toBeVisible()
  const frame = page.frameLocator('iframe[title="Kosár"]')
  const root = frame.locator("html")
  const measure = () => root.evaluate(() => {
    const area = (element: Element | null | undefined) => {
      if (!element) return null
      const { left, top, width, height } = element.getBoundingClientRect()
      return { left, top, width, height }
    }
    const boxes = [...(document.querySelector("desk-marks-layer")?.shadowRoot?.querySelectorAll("div") ?? [])]
    return {
      drawn: ["1", "2"].map((number) => area(boxes.find((box) => box.textContent === number))),
      elements: ["#heading", "#pay"].map((selector) => area(document.querySelector(selector))),
    }
  })
  // Before the prototype is parsed there is neither element nor box, and two lists of nothing would match.
  const { drawn, elements } = await rendered(root, measure, (areas) =>
    areas.elements.every((element) => element !== null) && matches(areas.elements)(areas.drawn))
  expect(drawn).toEqual(elements)
  await info.attach("marked-prototype", { body: await page.screenshot(), contentType: "image/png" })
})
