import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { fileURLToPath } from "node:url"
import type { BrowserContext, Page } from "@playwright/test"

const seed = fileURLToPath(new URL("../../../../apps/server/test/auth/browser-user.ts", import.meta.url))
const sessions = new Map<string, string>()

interface PostgresConnection {
  readonly host: string
  readonly user: string
  readonly database: string
  readonly passwordFile: string
}

export function createReader(dataFolder: string, origin: string, postgres?: PostgresConnection) {
  const user = { email: randomUUID() + "@example.invalid", password: randomUUID() }
  execFileSync("bun", [seed], { input: JSON.stringify({ dataFolder, origin, postgres, ...user }) })
  return user
}

export async function signIn(page: Page, user: ReturnType<typeof createReader>) {
  await page.getByLabel("E-mail-cím").fill(user.email)
  await page.getByLabel("Jelszó").fill(user.password)
  await page.getByRole("button", { name: "Belépés", exact: true }).click()
  await page.getByRole("button", { name: "Fiók", exact: true }).waitFor()
}

export async function login(dataFolder: string, origin: string, user = createReader(dataFolder, origin)) {
  const response = await fetch(new URL("/api/auth/sign-in/email", origin), {
    method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(user),
  })
  const cookie = response.headers.get("set-cookie")?.split(";")[0]
  if (!response.ok || !cookie) throw new Error(`Login failed (${String(response.status)})`)
  sessions.set(origin, cookie)
  return () => sessions.delete(origin)
}

export async function authenticate(context: BrowserContext, origin: string) {
  const cookie = fixtureCookie(origin)
  const split = cookie.indexOf("=")
  await context.addCookies([{ name: cookie.slice(0, split), value: cookie.slice(split + 1), url: origin, httpOnly: true }])
}

export function deskFetch(input: string | URL, init?: RequestInit) {
  const cookie = sessions.get(new URL(input).origin)
  if (!cookie) return fetch(input, init)
  const headers = new Headers(init?.headers)
  headers.set("cookie", cookie)
  return fetch(input, { ...init, headers, redirect: "error" })
}

export function fixtureCookie(origin: string) {
  const cookie = sessions.get(origin)
  if (!cookie) throw new Error("Missing browser session")
  return cookie
}
