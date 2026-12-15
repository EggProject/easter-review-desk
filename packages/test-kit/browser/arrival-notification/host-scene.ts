import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"
import { buildProbe } from "./bundle.ts"
import { startDeskOrigin } from "./desk-origin.ts"
import { openDesk, startForegroundWindow, waitingBadge } from "./desk.ts"
import { arrivalSession, arrivalTitle, sendReview, serviceUrl, textReview } from "./intake.ts"

const folder = await mkdtemp(join(tmpdir(), "arrival-notification-scene-"))
const service = await startService("apps/server/test/events/serve-arrival.ts")
try {
  const api = serviceUrl(service.line)
  const origin = await startDeskOrigin(await buildProbe(folder), api)
  const desk = `http://127.0.0.1:${String(origin.port)}`
  const browser = await chromium.launch({ headless: false })
  try {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 })
    await context.grantPermissions(["notifications"], { origin: desk })
    const page = await context.newPage()
    await openDesk(page, desk)
    await startForegroundWindow(browser)
    const reviewId = await sendReview(api, textReview(arrivalTitle, arrivalSession))
    await waitingBadge(page).and(page.getByText("1", { exact: true })).waitFor()
    console.log(JSON.stringify({ reviewId, title: arrivalTitle, sessionId: arrivalSession, stop: "Ctrl+C" }))
    await new Promise((resolve) => process.once("SIGINT", resolve))
  } finally {
    await browser.close()
    await origin.close()
  }
} finally {
  await service.stop()
  await rm(folder, { recursive: true, force: true })
}
