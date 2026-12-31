import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { expect, type BrowserContext, type Page, type Request } from "@playwright/test"
import { deskConditions } from "@easter-review-desk/browser-harness/config"
import { uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { textItem } from "./fixtures.ts"
import { deskTest } from "./harness.ts"
import { expectScreen, openBrowserPage, openDeskPage, waitForInboxRows } from "./reads.ts"

const test = deskTest()
// One more tab than the connections Chrome opens to one host over HTTP/1.1.
const tabCount = 7

function path(request: Request): string {
  return new URL(request.url()).pathname
}

/** The event streams that the server holds for this browser: asked for and not yet ended. */
function trackStreams(context: BrowserContext) {
  const open = new Set<Request>()
  const changes = new Set<() => void>()
  const notify = () => { changes.forEach((change) => { change() }) }
  const end = (request: Request) => { if (open.delete(request)) notify() }
  context.on("request", (request) => {
    if (path(request) !== eventsRoutes.stream) return
    open.add(request)
    notify()
  })
  context.on("requestfinished", end)
  context.on("requestfailed", end)
  return {
    closed(page: Page) {
      for (const request of open) if (request.frame().page() === page) end(request)
    },
    async expectCount(count: number) {
      await new Promise<void>((resolve) => {
        const check = () => {
          if (open.size !== count) return
          changes.delete(check)
          resolve()
        }
        changes.add(check)
        check()
      })
      expect(open.size).toBe(count)
    },
  }
}

async function upload(deskUrl: string, title: string): Promise<string> {
  const { meta } = textItem({ title, question: "Elfogadod a szöveget?" })
  return (await uploadReview(deskUrl, meta)).reviewId
}

test("shows the Desk in seven tabs of one browser over one event stream", async ({ browser, deskUrl }) => {
  const { context, page: first } = await openBrowserPage(browser, deskConditions)
  try {
    const streams = trackStreams(context)
    const reports: Page[] = []
    context.on("request", (request) => {
      if (path(request) === eventsRoutes.reportArrival) reports.push(request.frame().page())
    })
    const tabs = [first]
    while (tabs.length < tabCount) tabs.push(await context.newPage())
    for (const tab of tabs) {
      await openDeskPage(tab, `${deskUrl}/`, deskConditions)
      await expectScreen(tab, "Várakozók")
    }
    await streams.expectCount(1)

    const arrived = await upload(deskUrl, "Közös folyam")
    for (const tab of tabs) await waitForInboxRows(tab, [arrived])
    // Each tab reports an arrival when it shows it, so one report from each means it was shown once.
    await expect(first.locator('[data-slot="toast"]')).toHaveCount(1)
    await streams.expectCount(1)

    const [, ...others] = tabs
    const takenOver = context.waitForEvent("request", (request) => path(request) === eventsRoutes.stream)
    await first.close()
    streams.closed(first)
    await takenOver
    const next = await upload(deskUrl, "Átvett folyam")
    for (const tab of others) await waitForInboxRows(tab, [arrived, next])
    await streams.expectCount(1)
    for (const tab of others) {
      expect(reports.filter((reporter) => reporter === tab)).toHaveLength(2)
    }
  } finally {
    await context.close()
  }
})
