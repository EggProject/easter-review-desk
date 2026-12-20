import { receivePage } from "../../../../scripts/browser/receive-page.mts"
import { suite as screen } from "../submissions/config.ts"
import { eventsRoutes } from "@easter-review-desk-mcp/contract/http/events/group"
import { join } from "node:path"
import { expect, type Page } from "@playwright/test"

export async function buildConnectedScreen(folder: string): Promise<string> {
  return receivePage("submissions", folder)
}

export async function openConnectedDesk(page: Page, url: string, dist: string): Promise<void> {
  await page.emulateMedia({ colorScheme: screen.colorScheme })
  await page.route(`${url}${screen.screenBase}index.html`, (route) => route.fulfill({ path: join(dist, "index.html") }))
  await page.route(`${url}${screen.screenBase}assets/*`, (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1)
    if (!name) throw new Error("Missing connected screen asset")
    return route.fulfill({ path: join(dist, "assets", name) })
  })
  const both = Promise.withResolvers<undefined>()
  let streams = 0
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === eventsRoutes.stream) streams += 1
    if (streams === 2) both.resolve(undefined)
  })
  await page.goto(`${url}${screen.screenBase}index.html`)
  await expect(page.getByRole("heading", { name: "Beküldések", exact: true })).toBeVisible()
  await both.promise
  expect(streams).toBeGreaterThanOrEqual(2)
}
