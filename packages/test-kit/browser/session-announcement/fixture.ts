import { config } from "@easter-review-desk/browser-harness/config"
import { suite } from "./config.ts"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { buildScreens } from "./bundle.ts"

const decodeService = Schema.decodeUnknownSync(Schema.Struct({
  url: Schema.String,
  announcements: Schema.Array(Schema.String),
  reviews: Schema.Array(Schema.Struct({ id: Schema.String, sessionId: Schema.String, title: Schema.String })),
}))

export const test = base.extend<{ desk: ReturnType<typeof decodeService> }>({
  desk: async ({ page }, use) => {
    const folder = await mkdtemp(join(tmpdir(), "review-sessions-browser-"))
    try {
      const { inbox, assignment } = await buildScreens(folder)
      const server = await startService("apps/server/test/sessions/browser.ts")
      try {
        const desk = decodeService(server.line)
        const { url } = desk
        await page.route(`${url}/`, (route) => route.fulfill({ path: join(inbox, "index.html") }))
        await page.route(`${url}${suite.assignmentBase}`, (route) => route.fulfill({ path: join(assignment, "index.html") }))
        for (const [prefix, bundle] of [["/assets/", inbox], [`${suite.assignmentBase}assets/`, assignment]] as const) {
          await page.route(`${url}${prefix}*`, (route) => {
            const name = new URL(route.request().url()).pathname.slice(prefix.length)
            return route.fulfill({ path: join(bundle, "assets", name) })
          })
        }
        await use(desk)
      } finally {
        try {
          await page.close()
        } finally {
          await server.stop()
        }
      }
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  },
})

export async function evidence(page: Page, name: string) {
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(config.browser.deviceScaleFactor)
  const folder = fileURLToPath(new URL(`../../../../docs/evidence/${suite.evidenceDirectory}`, import.meta.url))
  await mkdir(folder, { recursive: true })
  await page.screenshot({ path: join(folder, name), animations: config.rendering.animations })
}
