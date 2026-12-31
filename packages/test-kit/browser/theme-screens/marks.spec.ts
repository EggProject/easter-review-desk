import { MarkColor } from "@easter-review-desk/domain-schemas/mark"
import { expect, test as raw } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { file, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { zipBytes } from "@easter-review-desk/test-fixtures/browser/app-routes/zip"
import { scaleArgument } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { flows } from "@easter-review-desk/test-fixtures/browser/review-flows/config"
import { seededTest } from "../review-flows/shared/service.ts"
import { pairs, prepare, screenLaunch } from "./config.ts"
import { markPalette } from "./probes/marks.ts"
import { checkLayer, markLayer, waitForRedraw } from "./probes/marks-layer.ts"

const width = flows.mobile.width
async function seedMarks(url: string) {
  const rows = MarkColor.literals.map(color => `<p id="${color}">${color}</p>`).join("")
  const bytes = new TextEncoder().encode(`<!doctype html><title>Marks</title>${rows}`)
  const archive = await zipBytes([{ name: "index.html", bytes }])
  return uploadReview(url, {
    sessionId: "marks", title: "Jelölések", page: "Színek", issueKey: "marks",
    kind: "html", question: "Minden jelölés látható?", tags: [],
    html: { flavor: "mockup", widths: [width], states: [{ folder: ".", label: "Színek", entry: "index.html" }] },
    markers: MarkColor.literals.map((color, index) => ({
      n: index + 1, color, sideId: "a", width, author: "agent", note: color,
      anchor: { selector: "#" + color, text: color }, x: 0, y: 0, w: 1, h: 1,
    })),
  }, [file("marks.zip", archive, "application/zip")], queue.clock)
}

const test = seededTest(seedMarks, queue.clock, raw)
test.use({ launchOptions: { args: [scaleArgument, ...screenLaunch.args] } })

for (const pair of pairs) {
  test(pair.folder + " mark palette in the Desk and the closed HTML overlay", async ({ page, deskUrl, seed }) => {
    await prepare(page, pair)
    await page.goto(`${deskUrl}/?review=${seed.reviewId}`)
    await page.getByRole("button", { name: `${String(width)} px`, exact: true }).click()
    const frame = page.locator("iframe")
    await expect(frame.contentFrame().locator("html")).toHaveJSProperty("clientWidth", width)
    await expect(frame.contentFrame().locator("desk-marks-layer")).toBeAttached()
    const palette = await markPalette(page)
    for (const [index, tone] of palette.entries()) {
      const row = page.locator("[data-html-mark-side]").filter({ hasText: tone.name })
      const badge = row.locator('[data-slot="badge"][data-variant="default"]')
      await expect(badge).toHaveText(String(index + 1))
      await expect(badge).toHaveCSS("background-color", tone.value)
      await expect(badge).toHaveCSS("color", tone.foreground)
    }
    const content = await (await frame.elementHandle()).contentFrame()
    if (!content) throw new Error("Missing marked HTML frame")
    const session = await page.context().newCDPSession(content)
    await withRelease(async () => {
      await session.send("DOM.enable")
      await session.send("CSS.enable")
      await waitForRedraw(session, (await markLayer(session)).nodeId)
      await checkLayer(session, await markLayer(session), palette)
    }, () => session.detach())
  })
}
