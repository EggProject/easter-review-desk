import { reviewThroughMcp } from "./mcp-review.ts"
import { expect, test, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { startProductionDesk } from "../../live-page-submit/service.ts"
import { differences, pixels } from "../shared/compare.ts"
import { evidenceRoot, parity } from "../config.ts"

const prototype = new URL("../../../../../docs/artifact/site/proto/index.html", import.meta.url)
const seed = fileURLToPath(new URL("../../../../../apps/server/test/auth/browser-user.ts", import.meta.url))
const callback = "https://client.invalid/callback"
const token = Schema.decodeUnknownSync(Schema.Struct({
  access_token: Schema.NonEmptyString, refresh_token: Schema.NonEmptyString, expires_in: Schema.Int,
}))

async function capture(page: Page, name: string) {
  const card = page.locator("main > [data-slot=card]")
  await card.waitFor()
  await page.evaluate(async () => { await document.fonts.ready })
  return pixels(await card.screenshot({ ...parity.screenshot, path: join(evidenceRoot, "../issue-475", name + ".png") }))
}

test("MCP consent matches the prototype and denial returns no code", async ({ page, context }) => {
  const desk = await startProductionDesk()
  try {
    const email = randomUUID() + "@example.invalid"
    const password = randomUUID()
    const client = execFileSync("bun", [seed], {
      input: JSON.stringify({ dataFolder: desk.store, origin: desk.url, email, password, redirect: callback }),
      encoding: "utf8",
    }).trim()
    const verifier = randomBytes(32).toString("base64url")
    const params = new URLSearchParams({
      client_id: client, redirect_uri: callback, response_type: "code", scope: "desk offline_access",
      resource: desk.url + "/mcp", state: randomUUID(), code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    })
    await page.route(callback + "**", (route) => route.fulfill({ body: "OK" }))
    const authorize = () => page.goto(desk.url + "/api/auth/oauth2/authorize?" + params.toString())
    await authorize()
    await page.getByLabel("E-mail-cím").fill(email)
    await page.getByLabel("Jelszó").fill(password)
    await page.getByRole("button", { name: "Belépés" }).click()
    await page.getByRole("button", { name: "Elutasítás" }).waitFor()
    const reference = await context.newPage()
    await reference.goto(prototype.href + "?screen=consent&" + params.toString())
    expect(differences(await capture(reference, "consent-reference"), await capture(page, "consent"), [])).toBe(0)
    await page.getByRole("button", { name: "Elutasítás" }).click()
    await page.waitForURL(callback + "**")
    const denied = new URL(page.url()).searchParams
    expect(denied.get("error")).toBe("access_denied")
    expect(denied.has("code")).toBe(false)
    params.set("state", randomUUID())
    await authorize()
    await page.getByRole("button", { name: "Engedélyezés" }).click()
    await page.waitForURL(callback + "**")
    const approved = new URL(page.url()).searchParams
    expect(approved.get("state")).toBe(params.get("state"))
    const exchange = async (grant: Record<string, string>) => {
      const response = await fetch(desk.url + "/api/auth/oauth2/token", {
        method: "POST", body: new URLSearchParams({ client_id: client, resource: desk.url + "/mcp", ...grant }),
      })
      expect(response.status).toBe(200)
      return token(await response.json())
    }
    const issued = await exchange({
      grant_type: "authorization_code", code: Schema.decodeUnknownSync(Schema.NonEmptyString)(approved.get("code")),
      code_verifier: verifier, redirect_uri: callback,
    })
    expect(issued.expires_in).toBe(3600)
    const refreshed = await exchange({ grant_type: "refresh_token", refresh_token: issued.refresh_token })
    expect(refreshed.refresh_token === issued.refresh_token).toBe(false)
    await reviewThroughMcp(page, desk.url, refreshed.access_token)
  } finally {
    await desk.stop()
  }
})
