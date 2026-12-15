import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Effect, Schema } from "effect"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { member, withArchiveFolder } from "../../../../apps/server/test/uploads/archive/fixtures.ts"
import { writeZip } from "../../../../apps/server/test/uploads/archive/zip-writer.ts"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { writeFixtureProject } from "./fixture-source.ts"
import { CART_VARIANTS, variantBundleFiles } from "./samples.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const tmpRoot = await mkdtemp(join(tmpdir(), "html-variants-fixture-"))

let deskServer: ReturnType<typeof Bun.serve> | undefined
let htmlService: StartedService | undefined
let shutdown: Promise<void> | undefined

function stop() {
  shutdown ??= Promise.all([deskServer?.stop(true), htmlService?.stop()]).then(
    () => undefined
  )
  return shutdown
}

function exit() {
  void stop().finally(() => process.exit(0))
}

process.on("exit", () => {
  rmSync(tmpRoot, { recursive: true, force: true })
})
process.on("SIGTERM", exit)
process.on("SIGINT", exit)

const isHtmlServiceLine = Schema.is(
  Schema.Struct({
    desk: Schema.String,
    entry: Schema.String,
  })
)

const isUploadResult = Schema.is(
  Schema.Struct({
    reviewId: Schema.String,
    round: Schema.Int,
  })
)

const decodeSnapshotResponse = Schema.decodeUnknownSync(
  Schema.toCodecJson(SnapshotResponse)
)

async function fileRoutes(folder: string, prefix: string) {
  const files = await readdir(folder, { withFileTypes: true })
  return Object.fromEntries(
    files
      .filter((entry) => entry.isFile())
      .map(({ name }) => {
        const path = encodeURIComponent(name)
        const file = Bun.file(join(folder, name))
        return [`${prefix}/${path}`, { GET: () => new Response(file) }]
      })
  )
}

async function uploadCartVariants(deskOrigin: string, htmlOrigin: string) {
  const members = CART_VARIANTS.flatMap((variant) =>
    variantBundleFiles(variant).map(({ path, content }) =>
      member(path, content)
    )
  )
  const zipBytes = await Effect.runPromise(
    withArchiveFolder(({ zip }) =>
      Effect.gen(function* () {
        yield* writeZip(zip, members)
        return yield* Effect.promise(() => Bun.file(zip).arrayBuffer())
      })
    )
  )

  const meta = {
    sessionId: "s-w22",
    title: "Kosár oldal: hol legyen az összesítő",
    question: "Hol legyen az összesítő a kosár oldalon?",
    kind: "variants",
    issueKey: "SHOP-102",
    page: "Kosár",
    tags: ["kosár", "elrendezés", "összesítő"],
    options: CART_VARIANTS.map((variant) => ({
      id: variant.id,
      label: variant.label,
      description: variant.description,
      recommended: variant.recommended,
      bundle: {
        flavor: "mockup",
        widths: [390, 768, 1280],
        states: [
          {
            folder: variant.id,
            entry: "index.html",
            label: variant.label,
          },
        ],
      },
    })),
    markers: [
      {
        author: "agent",
        optionId: "a",
        width: 1280,
        anchor: {
          selector: "#summary",
          text: "Összesen 17 970 Ft Tovább a pénztárhoz",
        },
        note: "Nézd meg az összesítő helyét a terméklista jobb oldalán.",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      },
    ],
  }

  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  body.append(
    "file",
    new Blob([zipBytes], { type: "application/zip" }),
    "cart-variants.zip"
  )

  const uploadResponse = await fetch(new URL("/api/reviews/", deskOrigin), {
    method: "POST",
    headers: { "x-review-desk": "1" },
    body,
  })
  const uploadResult: unknown = await uploadResponse.json()
  if (!uploadResponse.ok || !isUploadResult(uploadResult)) {
    throw new Error(
      `Failed HTML variants upload: ${String(uploadResponse.status)} ${JSON.stringify(uploadResult)}`
    )
  }

  const reviewPath = encodeURIComponent(uploadResult.reviewId)
  const snapshotResponse = await fetch(
    new URL(`/api/reviews/${reviewPath}`, deskOrigin)
  )
  const rawReview: unknown = snapshotResponse.ok
    ? await snapshotResponse.json()
    : undefined
  if (!snapshotResponse.ok) {
    throw new Error(
      `Invalid variants snapshot: ${String(snapshotResponse.status)}`
    )
  }
  const review = decodeSnapshotResponse(rawReview)
  if (
    review.kind !== "variants" ||
    review.options.length !== CART_VARIANTS.length
  ) {
    throw new Error(
      `Invalid variants snapshot: ${String(snapshotResponse.status)}`
    )
  }

  const entries: Record<string, { path: string; url: string }> = {}
  for (const variant of CART_VARIANTS) {
    const option = review.options.find((item) => item.id === variant.id)
    if (!option?.bundle) {
      throw new Error(`Missing projected option ${variant.id}`)
    }
    const path = `${variant.id}/${option.bundle.entry}`
    const encodedPath = path.split("/").map(encodeURIComponent).join("/")
    entries[variant.id] = {
      path,
      url: new URL(
        `/html/${reviewPath}/${String(uploadResult.round)}/${encodedPath}`,
        htmlOrigin
      ).href,
    }
  }

  return { reviewId: uploadResult.reviewId, entries }
}

async function liveSnapshotEvent(deskOrigin: string, reviewId: string) {
  const response = await fetch(
    new URL(`/api/reviews/${encodeURIComponent(reviewId)}`, deskOrigin)
  )
  if (!response.ok) {
    throw new Error(`Failed to fetch review ${reviewId}: ${String(response.status)}`)
  }
  const rawReview: unknown = await response.json()
  const { decision, ...review } = decodeSnapshotResponse(rawReview)
  const snapshot = {
    reviews: [review],
    decisions: decision ? [decision] : [],
    submissions: [],
    sessions: [{ id: "s-w22", folder: "" }],
    issues: [{ key: "SHOP-102", title: "Kosár" }],
  }
  const payload = JSON.stringify({ kind: "snapshot", state: snapshot })
  return `event: message\ndata: ${payload.replaceAll("\n", "\ndata: ")}\n\n`
}

async function start() {
  const outDir = await writeFixtureProject(tmpRoot, webFolder)
  execFileSync(
    process.execPath,
    [
      join(webFolder, "node_modules/vite/bin/vite.js"),
      "build",
      "--config",
      join(tmpRoot, "vite.config.mts"),
      "--outDir",
      outDir,
      "--emptyOutDir",
    ],
    { cwd: webFolder, stdio: ["ignore", 2, 2] }
  )

  htmlService = await startService("apps/server/test/html/serve.ts")
  if (!isHtmlServiceLine(htmlService.line)) {
    throw new Error(
      `Unexpected HTML service line: ${JSON.stringify(htmlService.line)}`
    )
  }
  const desk = htmlService.line.desk
  const htmlOrigin = new URL(htmlService.line.entry).origin
  const { reviewId, entries } = await uploadCartVariants(desk, htmlOrigin)

  const index = Bun.file(join(outDir, "index.html"))
  deskServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    routes: {
      "/": { GET: () => new Response(index) },
      "/api/events": {
        GET: async (request) => {
          const event = await liveSnapshotEvent(desk, reviewId)
          const stream = new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(event))
              request.signal.addEventListener("abort", () => {
                try {
                  controller.close()
                } catch {
                  // Stream already closed.
                }
              })
            },
          })
          return new Response(stream, {
            headers: {
              "content-type": "text/event-stream",
              "cache-control": "no-cache",
            },
          })
        },
      },
      "/fixture/config": {
        GET: () => Response.json({ htmlOrigin, reviewId, entries }),
      },
      "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
      ...(await fileRoutes(join(outDir, "assets"), "/assets")),
    },
    fetch: () => new Response(null, { status: 404 }),
  })

  console.log(
    JSON.stringify({
      desk,
      viewer: deskServer.url.origin,
      htmlOrigin,
      reviewId,
    })
  )
}

try {
  await start()
} catch (error) {
  await stop()
  throw error
}
