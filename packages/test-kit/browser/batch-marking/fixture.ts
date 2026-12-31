import { config as shared } from "@easter-review-desk/browser-harness/config"
import { suite as scenario } from "./config.ts"
import { execFileSync } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type APIRequestContext, type Page } from "@playwright/test"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

const serviceUrl = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))
const uploadResponse = Schema.decodeUnknownSync(Schema.Struct({ reviewId: Schema.String }))
const storedState = Schema.decodeUnknownSync(Schema.Struct({
  frames: Schema.Array(Schema.Struct({
    id: Schema.String,
    verdict: Schema.optional(Schema.String),
    note: Schema.optional(Schema.String),
  })),
  markers: Schema.Array(Schema.Struct({
    id: Schema.String, frameId: Schema.String, author: Schema.String, note: Schema.String,
    x: Schema.Number, y: Schema.Number, w: Schema.Number, h: Schema.Number,
    color: Schema.optional(Schema.String), shape: Schema.optional(Schema.String),
  })),
  decisions: Schema.Array(Schema.Unknown),
}))

const pictures = [
  { id: "f-dashboard-390", page: "Vezérlőpult", width: 390, height: 480, asset: "picture-24.svg" },
  { id: "f-dashboard-1440", page: "Vezérlőpult", width: 1440, height: 560, asset: "picture-25.svg" },
  { id: "f-products-390", page: "Termékek", width: 390, height: 480, asset: "picture-26.svg" },
] as const
export const firstId = pictures[0].id
export const nextId = pictures[1].id
export const markText = "A Leírás mező túl széles."
export const noteText = "A mezők közti köz mobilon túl nagy."
export const agentText = "Nézd meg a heti oszlopdiagramot a mobil vezérlőpulton."
export const seededRect = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }

async function upload(page: Page, request: APIRequestContext, url: string, dir: string) {
  const paths = await Promise.all(pictures.map(async ({ asset, id, width, height }) => {
    const svg = await readFile(new URL(`../../fixtures/prototype/media/${asset}`, import.meta.url), "utf8")
    const png = await page.evaluate(async ({ svg, width, height }) => {
      const picture = new Image()
      picture.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)
      await picture.decode()
      const canvas = document.createElement("canvas")
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext("2d")
      if (!context) throw new Error("Missing browser canvas")
      context.drawImage(picture, 0, 0, width, height)
      return canvas.toDataURL("image/png").slice("data:image/png;base64,".length)
    }, { svg, width, height })
    const path = `${id}.png`
    await writeFile(join(dir, path), Buffer.from(png, "base64"))
    return path
  }))
  execFileSync("bun", ["-e", `
    import { BunFileSystem } from "@effect/platform-bun"
    import { Effect } from "effect"
    import { join } from "node:path"
    import { member } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
    import { writeZip } from "@easter-review-desk/test-fixtures/server/uploads/archive/zip-writer"
    const dir = ${JSON.stringify(dir)}
    const paths = ${JSON.stringify(paths)}
    const members = await Promise.all(paths.map(async (path) =>
      member(path, new Uint8Array(await Bun.file(join(dir, path)).arrayBuffer()))
    ))
    await Effect.runPromise(writeZip(join(dir, "batch.zip"), members).pipe(
      Effect.provide(BunFileSystem.layer)
    ))
  `], { cwd: fileURLToPath(new URL("../../../../apps/server", import.meta.url)) })
  const response = await request.post(`${url}/api/reviews/`, {
    headers: { "X-Review-Desk": "1" },
    multipart: {
      meta: JSON.stringify({
        kind: "batch",
        sessionId: "review-session",
        title: "Admin oldalak",
        question: "Rendben vannak az admin oldalak?",
        issueKey: "SHOP",
        page: "Admin oldalak",
        tags: [],
        frames: pictures.map(({ id, page, width }) => ({
          id, page, image: { path: `${id}.png`, width, commit: "original" },
        })),
        markers: [{ ...seededRect, n: 1, frameId: firstId, author: "agent", note: agentText }],
      }),
      file: { name: "batch.zip", mimeType: "application/zip", buffer: await readFile(join(dir, "batch.zip")) },
    },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return uploadResponse(await response.json()).reviewId
}

async function createBatch(page: Page, request: APIRequestContext, webUrl: string, url: string, dir: string) {
  const id = await upload(page, request, url, dir)
  return {
    open: async () => {
      for (const prefix of ["api", "fixture"]) {
        await page.route(`${webUrl}/${prefix}/**`, async (route) => {
          const target = new URL(route.request().url())
          const response = await route.fetch({ url: `${url}${target.pathname}${target.search}` })
          await route.fulfill({ response })
        })
      }
      await page.goto(`${webUrl}/?review=${encodeURIComponent(id)}`)
      await expect(page.locator("[data-batch-detail] [data-frame-id]")).toHaveAttribute("data-frame-id", firstId)
    },
    read: async () => {
      const response = await request.get(`${url}/fixture/state/${encodeURIComponent(id)}`)
      expect(response.ok()).toBe(true)
      return storedState(await response.json())
    },
  }
}

export async function evidence(page: Page, name: string) {
  await page.screenshot({
    path: fileURLToPath(new URL(`../../../../docs/evidence/${scenario.evidence}/${name}.png`, import.meta.url)),
    animations: shared.rendering.animations,
  })
}

export const test = base.extend<{
  batch: Awaited<ReturnType<typeof createBatch>>
}, { webUrl: string }>({
  webUrl: [async ({}, use) => {
    const web = await startService(fileURLToPath(new URL("serve.ts", import.meta.url)))
    try {
      await use(serviceUrl(web.line).url)
    } finally {
      await web.stop()
    }
  }, { scope: "worker" }],
  batch: async ({ page, request, webUrl }, use) => {
    const dir = await mkdtemp(join(tmpdir(), "batch-marking-test-"))
    try {
      const server = await startService("apps/server/test/reviews/batch/browser.ts")
      try {
        await use(await createBatch(page, request, webUrl, serviceUrl(server.line).url, dir))
      } finally {
        try {
          await page.unrouteAll({ behavior: "wait" })
        } finally {
          await server.stop()
        }
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  },
})
