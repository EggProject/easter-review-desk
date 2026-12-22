import { execFileSync } from "node:child_process"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"

const seed = fileURLToPath(new URL("../../../../../apps/server/test/auth/browser-user.ts", import.meta.url))

export async function openConsent(page: Page, desk: { store: string; url: string }) {
  const redirect = "https://client.invalid/callback"
  const email = randomUUID() + "@example.invalid"
  const password = randomUUID()
  const client = execFileSync("bun", [seed], {
    input: JSON.stringify({ dataFolder: desk.store, origin: desk.url, email, password, redirect }),
    encoding: "utf8",
  }).trim()
  const verifier = randomBytes(32).toString("base64url")
  const params = new URLSearchParams({
    client_id: client, redirect_uri: redirect, response_type: "code", scope: "desk offline_access",
    resource: desk.url + "/mcp", state: randomUUID(), code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  })
  await page.goto(desk.url + "/api/auth/oauth2/authorize?" + params.toString())
  await page.getByLabel("E-mail-cím").fill(email)
  await page.getByLabel("Jelszó").fill(password)
  await page.getByRole("button", { name: "Belépés" }).click()
  await expect(page.getByRole("button", { name: "Engedélyezés" })).toBeEnabled()
  await expect(page.locator("main dl > dd")).toHaveText([client, redirect])
}
