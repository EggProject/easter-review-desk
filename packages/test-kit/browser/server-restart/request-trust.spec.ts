import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { config } from "@easter-review-desk/browser-harness/config"
import { expect } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { withServer } from "./server.ts"

test("accepts a Desk write and refuses a form submitted from another origin", async ({ page }) => {
  await withServer(async (origin) => {
    await authenticate(page.context(), origin)
    await page.goto(origin)
    const endpoint = `${origin}/api/sessions`
    const status = await page.evaluate(async (url) => (await fetch(url, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "local" }),
    })).status, endpoint)
    expect(status).toBe(200)
    expect(await (await page.request.get(`${endpoint}/local`)).json()).toEqual({ id: "local" })

    const foreign = origin.replace(config.fixtures.host, "localhost")
    await page.goto(foreign)
    const response = page.waitForResponse(endpoint)
    await page.evaluate((url) => {
      const form = document.createElement("form")
      form.method = "post"
      form.action = url
      document.body.append(form)
      form.submit()
    }, endpoint)
    const denied = await response
    expect(await denied.request().headerValue("origin")).toBe(foreign)
    expect(denied.status()).toBe(403)
    expect(await denied.json()).toEqual({ _tag: "RequestRefused", reason: "UntrustedOrigin" })
  })
})
