import { execFileSync } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  expect,
  test as base,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test"
import { Schema } from "effect"
import { Batch } from "@easter-review-desk-mcp/contract/domain/review"
import { startService } from "../../src/browser/service.ts"

const serviceUrl = Schema.decodeUnknownSync(
  Schema.Struct({ url: Schema.String })
)
const uploadResponse = Schema.decodeUnknownSync(
  Schema.Struct({ reviewId: Schema.String })
)
const storedState = Schema.decodeUnknownSync(
  Schema.Struct({
    status: Schema.String,
    frames: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        page: Schema.String,
        shot: Schema.Struct({
          src: Schema.String,
          width: Schema.Number,
        }),
        verdict: Schema.optional(Schema.String),
        note: Schema.optional(Schema.String),
      })
    ),
    markers: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        n: Schema.Number,
        frameId: Schema.String,
        author: Schema.String,
        note: Schema.String,
        x: Schema.Number,
        y: Schema.Number,
        w: Schema.Number,
        h: Schema.Number,
        color: Schema.optional(Schema.String),
        shape: Schema.optional(Schema.String),
      })
    ),
    decisions: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        reviewId: Schema.String,
        outcome: Schema.String,
        optionLabel: Schema.String,
        note: Schema.String,
      })
    ),
  })
)

const SnapshotBatch = Schema.Struct({
  reviews: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      frames: Schema.optional(
        Schema.Array(
          Schema.Struct({
            id: Schema.String,
            page: Schema.String,
            shot: Schema.Struct({
              src: Schema.String,
              width: Schema.Number,
              height: Schema.Number,
            }),
          })
        )
      ),
      markers: Schema.optional(
        Schema.Array(
          Schema.Struct({
            frameId: Schema.optional(Schema.String),
            author: Schema.String,
            x: Schema.Number,
            y: Schema.Number,
            w: Schema.Number,
            h: Schema.Number,
            note: Schema.String,
          })
        )
      ),
    })
  ),
})

const decodeSnapshot = Schema.decodeUnknownSync(SnapshotBatch)

const FixtureReviewState = Schema.Struct({
  status: Batch.fields.status,
  rounds: Batch.fields.rounds,
  comments: Batch.fields.comments,
  frames: Batch.fields.frames,
  markers: Batch.fields.markers,
  decisions: Schema.Array(Schema.Struct({ id: Schema.String })),
})
const decodeFixtureReviewState = Schema.decodeUnknownSync(FixtureReviewState)
const decodeBatch = Schema.decodeUnknownSync(Batch)

interface BatchFrameMeta {
  readonly id: string
  readonly page: string
  readonly width: number
  readonly height: number
  readonly asset: string
}

interface BatchSeedBundle {
  readonly frames: ReadonlyArray<BatchFrameMeta>
  readonly markers: ReadonlyArray<{
    readonly frameId: string
    readonly author: string
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
    readonly note: string
  }>
  readonly zip: Buffer
}

async function buildBundle(browser: Browser): Promise<BatchSeedBundle> {
  const snapshotRaw: unknown = JSON.parse(
    await readFile(
      new URL("../../fixtures/prototype/snapshot.json", import.meta.url),
      "utf8"
    )
  )
  const snapshot = decodeSnapshot(snapshotRaw)
  const batch = snapshot.reviews.find((review) => review.id === "r-admin-batch")
  if (!batch?.frames?.length) {
    throw new Error("Missing r-admin-batch frames in prototype snapshot")
  }
  const frames: BatchFrameMeta[] = batch.frames.map((frame) => {
    const prefix = "/api/media/"
    const asset = frame.shot.src.startsWith(prefix)
      ? frame.shot.src.slice(prefix.length)
      : frame.shot.src
    return {
      id: frame.id,
      page: frame.page,
      width: frame.shot.width,
      height: frame.shot.height,
      asset,
    }
  })
  const markers = (batch.markers ?? []).flatMap((marker) =>
    marker.frameId
      ? [
          {
            frameId: marker.frameId,
            author: marker.author,
            x: marker.x,
            y: marker.y,
            w: marker.w,
            h: marker.h,
            note: marker.note,
          },
        ]
      : []
  )

  const dir = await mkdtemp(join(tmpdir(), "batch-results-zip-"))
  let context: BrowserContext | undefined
  try {
    context = await browser.newContext()
    const page = await context.newPage()
    const paths = await Promise.all(
      frames.map(async ({ asset, id, width, height }) => {
        const svg = await readFile(
          new URL(`../../fixtures/prototype/media/${asset}`, import.meta.url),
          "utf8"
        )
        const png = await page.evaluate(
          async ({ svg, width, height }) => {
            const picture = new Image()
            picture.src =
              "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)
            await picture.decode()
            const canvas = document.createElement("canvas")
            canvas.width = width
            canvas.height = height
            const ctx = canvas.getContext("2d")
            if (!ctx) throw new Error("Missing browser canvas")
            ctx.drawImage(picture, 0, 0, width, height)
            return canvas
              .toDataURL("image/png")
              .slice("data:image/png;base64,".length)
          },
          { svg, width, height }
        )
        const path = `${id}.png`
        await writeFile(join(dir, path), Buffer.from(png, "base64"))
        return path
      })
    )
    execFileSync(
      "bun",
      [
        "-e",
        `
      import { BunFileSystem } from "@effect/platform-bun"
      import { Effect } from "effect"
      import { join } from "node:path"
      import { member } from "./test/reviews/intake/assets.ts"
      import { writeZip } from "./test/uploads/archive/zip-writer.ts"
      const dir = ${JSON.stringify(dir)}
      const paths = ${JSON.stringify(paths)}
      const members = await Promise.all(paths.map(async (path) =>
        member(path, new Uint8Array(await Bun.file(join(dir, path)).arrayBuffer()))
      ))
      await Effect.runPromise(writeZip(join(dir, "batch.zip"), members).pipe(
        Effect.provide(BunFileSystem.layer)
      ))
    `,
      ],
      {
        cwd: fileURLToPath(
          new URL("../../../../apps/server", import.meta.url)
        ),
      }
    )
    const zip = await readFile(join(dir, "batch.zip"))
    return { frames, markers, zip }
  } finally {
    try {
      await context?.close()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
}

async function uploadBatch(
  request: APIRequestContext,
  url: string,
  bundle: BatchSeedBundle
) {
  const response = await request.post(`${url}/api/reviews/`, {
    headers: { "X-Review-Desk": "1" },
    multipart: {
      meta: JSON.stringify({
        kind: "batch",
        sessionId: "s-w22",
        title: "Admin oldalak: 13 oldal két szélességben",
        question: "Rendben vannak az admin oldalak mobilon és asztali szélességen?",
        issueKey: "SHOP-104",
        page: "Admin oldalak",
        tags: ["admin", "képcsoport"],
        frames: bundle.frames.map(({ id, page, width }) => ({
          id,
          page,
          image: { path: `${id}.png`, width, commit: "a1b2c3d" },
        })),
        markers: bundle.markers,
      }),
      file: {
        name: "batch.zip",
        mimeType: "application/zip",
        buffer: bundle.zip,
      },
    },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return uploadResponse(await response.json()).reviewId
}

async function createBatch(
  page: Page,
  request: APIRequestContext,
  webUrl: string,
  url: string,
  bundle: BatchSeedBundle
) {
  const id = await uploadBatch(request, url, bundle)
  return {
    id,
    apiUrl: url,
    review: async () => {
      const response = await request.get(
        `${url}/fixture/state/${encodeURIComponent(id)}`
      )
      expect(response.ok()).toBe(true)
      const stored = decodeFixtureReviewState(await response.json())
      const decision = stored.decisions.at(-1)
      return decodeBatch({
        id,
        kind: "batch",
        status: stored.status,
        frames: stored.frames,
        markers: stored.markers,
        rounds: stored.rounds,
        comments: stored.comments,
        ...(decision === undefined ? {} : { decisionId: decision.id }),
        title: "Admin oldalak: 13 oldal két szélességben",
        question:
          "Rendben vannak az admin oldalak mobilon és asztali szélességen?",
        issueKey: "SHOP-104",
        sessionId: "s-w22",
        page: "Admin oldalak",
        tags: ["admin", "képcsoport"],
        options: [],
        createdAt: "2026-12-11T15:30:00.000Z",
      })
    },
    publish: async (event: unknown) => {
      const response = await request.post(`${webUrl}/event-feed/publish`, {
        data: event,
      })
      expect(response.ok(), await response.text()).toBe(true)
    },
    open: async (options?: { approveInitial?: number; peers?: number }) => {
      if (options?.approveInitial) {
        for (const frame of bundle.frames.slice(0, options.approveInitial)) {
          const response = await request.patch(
            `${url}/api/reviews/${encodeURIComponent(id)}/frames/${encodeURIComponent(frame.id)}`,
            { data: { verdict: "ok" } }
          )
          expect(response.ok(), await response.text()).toBe(true)
        }
      }
      for (const prefix of ["api", "fixture"]) {
        await page.route(`${webUrl}/${prefix}/**`, async (route) => {
          const target = new URL(route.request().url())
          if (target.pathname === "/api/events") {
            await route.continue()
            return
          }
          const response = await route.fetch({
            url: `${url}${target.pathname}${target.search}`,
          })
          await route.fulfill({ response })
        })
      }
      const peers = options?.peers ? `&peers=${String(options.peers)}` : ""
      await page.goto(`${webUrl}/?review=${encodeURIComponent(id)}${peers}`)
      await page.waitForSelector("[data-batch-detail] [data-frame-id]", {
        timeout: 15000,
      })
    },
    read: async () => {
      const response = await request.get(
        `${url}/fixture/state/${encodeURIComponent(id)}`
      )
      expect(response.ok()).toBe(true)
      return storedState(await response.json())
    },
  }
}

export async function evidence(page: Page, name: string) {
  const folder = fileURLToPath(
    new URL("../../../../docs/evidence/issue-52/", import.meta.url)
  )
  await mkdir(folder, { recursive: true })
  await page.screenshot({
    path: join(folder, `${name}.png`),
    animations: "disabled",
  })
}

export const test = base.extend<
  { batch: Awaited<ReturnType<typeof createBatch>> },
  { webUrl: string; bundle: BatchSeedBundle }
>({
  webUrl: [
    async ({}, use) => {
      const web = await startService(
        fileURLToPath(new URL("serve.ts", import.meta.url))
      )
      try {
        await use(serviceUrl(web.line).url)
      } finally {
        await web.stop()
      }
    },
    { scope: "worker", timeout: 60_000 },
  ],
  bundle: [
    async ({ browser }, use) => {
      const bundle = await buildBundle(browser)
      await use(bundle)
    },
    { scope: "worker", timeout: 60_000 },
  ],
  batch: async ({ page, request, webUrl, bundle }, use) => {
    const server = await startService("apps/server/test/reviews/batch/serve.ts")
    try {
      await use(
        await createBatch(
          page,
          request,
          webUrl,
          serviceUrl(server.line).url,
          bundle
        )
      )
    } finally {
      await server.stop()
    }
  },
})
