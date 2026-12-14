import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"

const evidence = fileURLToPath(new URL("../../../../docs/evidence/issue-34/sse-reconnect.png", import.meta.url))
const initial = [
  "review-checkout", "Checkout copy", "waiting-agent",
  "review-initial", "Product card", "waiting-user",
]
const updated = [
  "review-checkout", "Updated checkout copy", "waiting-user",
  "review-initial", "Product card", "waiting-user",
]

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })

test("reconnects one of two Chrome EventSource consumers to the same saved state without HTTP state reads", async ({ page }) => {
  const service = await startService("apps/server/test/events/serve.ts")
  try {
    const { line } = service
    if (typeof line !== "object" || line === null || !("url" in line) || typeof line.url !== "string") {
      throw new Error(`Missing event service URL: ${JSON.stringify(line)}`)
    }
    const { url } = line
    const requests: string[] = []
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname
      if (path.startsWith("/api/")) requests.push(`${request.method()} ${path}`)
    })
    for (const name of ["index.html", "app.js"]) {
      const path = fileURLToPath(new URL(name, import.meta.url))
      await page.route(`${url}/probe/${name}`, (route) => route.fulfill({ path }))
    }
    await page.goto(`${url}/probe/index.html`)

    const first = page.getByRole("region", { name: "Consumer A" })
    const second = page.getByRole("region", { name: "Consumer B" })
    for (const panel of [first, second]) {
      await expect(panel.getByRole("status", { name: "Connection" })).toHaveText("Connected · snapshot 1")
      await expect(panel.getByRole("cell")).toHaveText(initial)
      await expect(panel.locator("output")).toHaveText("2 reviews · 1 waiting · 1 decision")
    }
    await first.getByRole("button", { name: "Disconnect" }).click()
    await expect(first.getByRole("status", { name: "Connection" })).toHaveText("Disconnected")

    const write = await page.evaluate(async () => {
      const body = new FormData()
      body.set("meta", JSON.stringify({
        reviewId: "review-checkout", kind: "text", title: "Updated checkout copy",
        sessionId: "review-session", issueKey: "SHOP-101", page: "Checkout",
        question: "Is the new copy clear?", tags: ["copy"],
        before: { label: "Before", text: "Continue" },
        after: { label: "After", text: "Continue to payment" },
      }))
      const response = await fetch("/api/reviews/", {
        method: "POST", headers: { "x-review-desk": "1" }, body,
      })
      const result: unknown = await response.json()
      return { status: response.status, result }
    })
    expect(write, "saved review while Consumer A is disconnected").toMatchObject({
      status: 200, result: { reviewId: "review-checkout", round: 2 },
    })
    await expect(second.getByRole("status", { name: "Connection" })).toHaveText("Connected · live review update")
    await expect(second.getByRole("cell")).toHaveText(updated)
    await expect(second.locator("output")).toHaveText("2 reviews · 2 waiting · 1 decision")
    await expect(first.getByRole("status", { name: "Connection" })).toHaveText("Disconnected")
    await expect(first.getByRole("cell")).toHaveText(initial)
    await expect(first.locator("output")).toHaveText("2 reviews · 1 waiting · 1 decision")

    await first.getByRole("button", { name: "Reconnect" }).click()
    await expect(first.getByRole("status", { name: "Connection" })).toHaveText("Connected · snapshot 2")
    await expect(first.getByRole("cell")).toHaveText(await second.getByRole("cell").allTextContents())
    await expect(first.locator("output")).toHaveText(await second.locator("output").innerText())
    expect(requests, "API request log through reconnection").toStrictEqual([
      "GET /api/events", "GET /api/events", "POST /api/reviews/", "GET /api/events",
    ])
    await page.screenshot({ path: evidence })
  } finally {
    await service.stop()
  }
})
