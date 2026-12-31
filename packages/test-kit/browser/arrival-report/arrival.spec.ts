import { expect, test } from "@playwright/test"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

const cases = [
  { mode: "confirmed", name: "delivers the browser report for the saved review" },
  { mode: "denied", name: "delivers the browser's negative reason for the saved review" },
  { mode: "disconnected", name: "times out for the saved review after Chrome disconnects" },
] as const

for (const { mode, name } of cases) {
  test(name, async ({ page }) => {
    const service = await startService(
      "apps/server/test/events/browser-arrival.ts", mode === "disconnected" ? ["--test-clock"] : [],
    )
    try {
      const { line } = service
      if (typeof line !== "object" || line === null || !("url" in line) || typeof line.url !== "string") {
        throw new Error(`Missing event service URL: ${JSON.stringify(line)}`)
      }
      const { url } = line
      await page.route(`${url}/probe`, (route) => route.fulfill({ contentType: "text/html", body: "<title>Arrival probe</title>" }))
      await page.goto(`${url}/probe`)

      const result = await page.evaluate(async (mode) => {
        const source = new EventSource("/api/events")
        const nextEvent = () => new Promise<unknown>((resolve, reject) => {
          source.onmessage = ({ data }: MessageEvent<unknown>) => {
            try {
              if (typeof data !== "string") throw new Error("Expected text in the event stream")
              const event: unknown = JSON.parse(data)
              resolve(event)
            } catch (error) {
              reject(error instanceof Error ? error : new Error(String(error)))
            }
          }
          source.onerror = () => { reject(new Error("Event stream interrupted")) }
        })
        try {
          const snapshot = await nextEvent()
          if (mode === "disconnected") source.close()
          const connection = source.readyState
          const change = mode === "disconnected" ? undefined : nextEvent()
          const body = new FormData()
          body.set("meta", JSON.stringify({
            kind: "text", title: "Checkout copy", sessionId: "review-session", issueKey: "SHOP-101",
            page: "Checkout", question: "Is the new copy clear?", tags: ["copy"],
            before: { label: "Before", text: "Continue" },
            after: { label: "After", text: "Continue to payment" },
          }))
          const upload = await fetch("/api/reviews/", {
            method: "POST", headers: { "x-review-desk": "1" }, body,
          })
          const saved: unknown = await upload.json()
          if (!upload.ok || typeof saved !== "object" || saved === null ||
            !("reviewId" in saved) || typeof saved.reviewId !== "string") {
            throw new Error(`Upload failed (${String(upload.status)}): ${JSON.stringify(saved)}`)
          }
          const event = await change
          let report
          if (mode !== "disconnected") {
            if (typeof event !== "object" || event === null || !("kind" in event) || event.kind !== "review" ||
              !("review" in event) || typeof event.review !== "object" || event.review === null ||
              !("id" in event.review) || event.review.id !== saved.reviewId) {
              throw new Error(`Expected the saved review event: ${JSON.stringify(event)}`)
            }
            const outcome = mode === "confirmed"
              ? { reviewId: event.review.id, notified: true }
              : { reviewId: event.review.id, notified: false, reason: "Permission was denied." }
            const response = await fetch("/api/events/arrival", {
              method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(outcome),
            })
            report = { status: response.status, text: await response.text() }
          } else {
            const query = new URLSearchParams({ reviewId: saved.reviewId, milliseconds: "2000" })
            const clock = await fetch(`/probe/advance-clock?${query}`, { method: "POST" })
            if (clock.status !== 200) throw new Error(`Arrival deadline not reached: ${String(clock.status)}`)
          }
          const observation = await fetch(`/api/events/arrival/${encodeURIComponent(saved.reviewId)}`)
          if (!observation.ok) throw new Error(`Arrival outcome lookup failed: ${String(observation.status)}`)
          const outcome: unknown = await observation.json()
          return { snapshot, connection, reviewId: saved.reviewId, event, report, outcome }
        } finally {
          source.close()
        }
      }, mode)

      expect(result.snapshot).toMatchObject({ kind: "snapshot", state: { reviews: [] } })
      if (mode === "disconnected") {
        expect(result.connection).toBe(2)
        expect(result.report).toBeUndefined()
        expect(result.outcome).toStrictEqual({
          reviewId: result.reviewId, notified: false, status: "disconnected",
          reason: "No browser reported the notification outcome.",
        })
      } else {
        expect(result.event).toMatchObject({ kind: "review", review: { id: result.reviewId, title: "Checkout copy" } })
        expect(result.report).toStrictEqual({ status: 204, text: "" })
        expect(result.outcome).toStrictEqual(mode === "confirmed"
          ? { reviewId: result.reviewId, notified: true, status: "granted" }
          : { reviewId: result.reviewId, notified: false, status: "denied", reason: "Permission was denied." })
      }
    } finally {
      await service.stop()
    }
  })
}
