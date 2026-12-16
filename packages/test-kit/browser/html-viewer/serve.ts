import { Effect, Predicate, Schema } from "effect"
import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { member, withArchiveFolder } from "../../../../apps/server/test/uploads/archive/fixtures.ts"
import { writeZip } from "../../../../apps/server/test/uploads/archive/zip-writer.ts"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { fixtureAppTsx, writeFixtureProject } from "./fixture-source.ts"
import { SAMPLE_SPECS, type SampleBundleSpec } from "./samples.ts"

export const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))

interface DeskFixture {
  readonly events: (request: Request) => Response | Promise<Response>
  readonly config: () => Response
  readonly log: (viewerOrigin: string) => Record<string, unknown>
}

export async function fileRoutes(folder: string, prefix: string) {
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

function isHtmlServiceLine(value: unknown): value is { desk: string; entry: string } {
  return (
    Predicate.isObject(value) &&
    typeof value.desk === "string" &&
    typeof value.entry === "string"
  )
}

const isUploadResponse = Schema.is(Schema.Struct({
  reviewId: Schema.String,
  round: Schema.Int,
}))

const isHtmlSnapshot = Schema.is(Schema.Struct({
  id: Schema.String,
  kind: Schema.Literal("html"),
  rounds: Schema.Array(Schema.Struct({ n: Schema.Int })),
  panes: Schema.Array(Schema.Struct({
    id: Schema.Literals(["a", "b"]),
    label: Schema.String,
    bundle: Schema.Struct({
      entry: Schema.String,
      files: Schema.Record(Schema.String, Schema.String),
    }),
  })),
}))

const decodeStoredMedia = Schema.decodeUnknownSync(Schema.Struct({
  media: Schema.Struct({
    files: Schema.Array(Schema.Struct({ path: Schema.String, name: Schema.String })),
  }),
}))

interface RawSnapshot {
  reviews: Record<string, unknown>[]
  [key: string]: unknown
}

function isRawSnapshot(value: unknown): value is RawSnapshot {
  return (
    Predicate.isObject(value) &&
    "reviews" in value &&
    Array.isArray(value.reviews) &&
    value.reviews.every(Predicate.isObject)
  )
}

function normalizeFolderPrefix(folder: string): string {
  return folder === "" || folder === "." ? "" : `${folder.replace(/\/+$/, "")}/`
}

export async function uploadBundle(
  deskOrigin: string,
  name: string,
  files: readonly { path: string; content: Buffer }[],
  meta: object
) {
  const members = files.map(({ path, content }) => member(path, content))
  const zipBytes = await Effect.runPromise(withArchiveFolder(({ zip }) => Effect.gen(function* () {
    yield* writeZip(zip, members)
    return yield* Effect.promise(() => Bun.file(zip).arrayBuffer())
  })))
  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  body.append("file", new Blob([zipBytes], { type: "application/zip" }), `${name}.zip`)

  const uploadResponse = await fetch(new URL("/api/reviews/", deskOrigin), {
    method: "POST",
    headers: { "x-review-desk": "1" },
    body,
  })
  const uploadResult: unknown = await uploadResponse.json()
  if (!uploadResponse.ok || !isUploadResponse(uploadResult)) {
    throw new Error(
      `Failed HTML bundle upload for ${name}: ${String(uploadResponse.status)} ${JSON.stringify(uploadResult)}`
    )
  }
  return uploadResult
}

export function htmlBundleEntry(htmlOrigin: string, reviewPath: string, round: number, path: string) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/")
  const url = new URL(`/html/${reviewPath}/${String(round)}/${encodedPath}`, htmlOrigin).href
  return { path, url }
}

async function uploadSpec(deskOrigin: string, spec: SampleBundleSpec, htmlOrigin: string) {
  const files = spec.panes.flatMap((pane) => pane.files)
  const uploadResult = await uploadBundle(deskOrigin, spec.reviewId, files, {
    sessionId: "s-w27",
    title: spec.title,
    question: spec.question,
    kind: "html",
    issueKey: "SHOP-101",
    page: "Rendelések",
    tags: ["html", spec.flavor],
    html: {
      flavor: spec.flavor,
      widths: [...spec.widths],
      states: spec.panes.map((pane) => ({
        label: pane.label,
        folder: pane.folder,
        entry: pane.entry,
      })),
    },
  })

  const reviewPath = encodeURIComponent(uploadResult.reviewId)
  const snapshotResponse = await fetch(new URL(`/api/reviews/${reviewPath}`, deskOrigin))
  const review: unknown = snapshotResponse.ok ? await snapshotResponse.json() : undefined
  if (
    !snapshotResponse.ok ||
    !isHtmlSnapshot(review) ||
    review.id !== uploadResult.reviewId ||
    review.rounds.at(-1)?.n !== uploadResult.round ||
    review.panes.length !== spec.panes.length
  ) {
    throw new Error(`Invalid HTML snapshot for ${uploadResult.reviewId}: ${String(snapshotResponse.status)}`)
  }

  const mediaResponse = await fetch(new URL(`/fixture/state/${reviewPath}`, deskOrigin))
  if (!mediaResponse.ok) {
    throw new Error(`Failed to read stored media for ${uploadResult.reviewId}: ${String(mediaResponse.status)}`)
  }
  const { media } = decodeStoredMedia(await mediaResponse.json())
  const entries: Partial<Record<"a" | "b", { path: string; url: string }>> = {}
  for (const [index, pane] of review.panes.entries()) {
    const sample = spec.panes[index]
    const expectedId = index === 0 ? "a" : "b"
    if (sample === undefined || pane.id !== expectedId || pane.label !== sample.label || pane.bundle.entry !== sample.entry) {
      throw new Error(`Unexpected projected pane ${pane.id} for ${spec.reviewId}`)
    }
    const prefix = normalizeFolderPrefix(sample.folder)
    const expectedPaths = sample.files.map(({ path }) => path.slice(prefix.length))
    if (Object.keys(pane.bundle.files).length !== expectedPaths.length) {
      throw new Error(`Unexpected number of projected files in pane ${pane.id} for ${spec.reviewId}`)
    }
    for (const path of expectedPaths) {
      const file = media.files.find((file) => file.path === prefix + path)
      if (!file || pane.bundle.files[path] !== `/api/media/${encodeURIComponent(file.name)}`) {
        throw new Error(`Incorrect projected media URL for ${prefix}${path} in ${spec.reviewId}`)
      }
    }

    entries[pane.id] = htmlBundleEntry(htmlOrigin, reviewPath, uploadResult.round, prefix + pane.bundle.entry)
  }
  return { review, entries }
}

export function snapshotResponse(snapshot: object, signal?: AbortSignal): Response {
  const payload = JSON.stringify({ kind: "snapshot", state: snapshot })
  const event = `event: message\ndata: ${payload.replaceAll("\n", "\ndata: ")}\n\n`
  const headers = { "content-type": "text/event-stream" }
  if (!signal) return new Response(event, { headers })

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(Buffer.from(event))
      signal.addEventListener("abort", () => {
        try {
          controller.close()
        } catch {
          // The reader can cancel before the request aborts.
        }
      }, { once: true })
    },
  })
  return new Response(stream, { headers: { ...headers, "cache-control": "no-cache" } })
}

export async function startFixture(
  name: string,
  fixtureApp: string,
  title: string,
  prepare: (deskOrigin: string, htmlOrigin: string) => Promise<DeskFixture>
): Promise<void> {
  const tmpRoot = await mkdtemp(join(tmpdir(), `${name}-fixture-`))
  let deskServer: ReturnType<typeof Bun.serve> | undefined
  let htmlService: StartedService | undefined
  let shutdown: Promise<void> | undefined

  function stop() {
    shutdown ??= Promise.all([deskServer?.stop(true), htmlService?.stop()]).then(() => undefined)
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

  try {
    const outDir = await writeFixtureProject(tmpRoot, webFolder, fixtureApp, title)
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
      throw new Error(`Unexpected HTML service line: ${JSON.stringify(htmlService.line)}`)
    }
    const deskOrigin = htmlService.line.desk
    const htmlOrigin = new URL(htmlService.line.entry).origin
    const { events, config, log } = await prepare(deskOrigin, htmlOrigin)

    const index = Bun.file(join(outDir, "index.html"))
    deskServer = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      routes: {
        "/": { GET: () => new Response(index) },
        "/api/events": { GET: (request) => events(request) },
        "/fixture/config": { GET: () => config() },
        "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
        ...(await fileRoutes(join(outDir, "assets"), "/assets")),
      },
      fetch: () => new Response(null, { status: 404 }),
    })
    console.log(JSON.stringify(log(deskServer.url.origin)))
  } catch (error) {
    await stop()
    throw error
  }
}

if (import.meta.main) {
  await startFixture("html-viewer", fixtureAppTsx(), "Review Desk HTML Fixture", async (deskOrigin, htmlOrigin) => {
    const uploadedReviews: Array<Record<string, unknown>> = []
    const reviewIds: Record<string, string> = {}
    const entriesByReview: Record<string, Partial<Record<"a" | "b", { path: string; url: string }>>> = {}

    for (const spec of SAMPLE_SPECS) {
      const { review, entries } = await uploadSpec(deskOrigin, spec, htmlOrigin)
      uploadedReviews.push(review)
      reviewIds[spec.reviewId] = review.id
      entriesByReview[review.id] = entries
    }

    const rawText = await Bun.file(
      new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
    ).text()
    const parsedSnapshot: unknown = JSON.parse(rawText)
    if (!isRawSnapshot(parsedSnapshot)) {
      throw new Error("Invalid prototype snapshot")
    }

    const specIds = new Set(SAMPLE_SPECS.map((spec) => spec.reviewId))
    const remainingReviews = parsedSnapshot.reviews.filter((review) => {
      const id = typeof review.id === "string" ? review.id : ""
      return !specIds.has(id)
    })
    const invalidReview: Record<string, unknown> = {
      id: "r-invalid-html",
      title: "Érvénytelen HTML csomag",
      question: "Mi látszik hiányzó belépési oldal esetén?",
      issueKey: "SHOP-101",
      sessionId: "s-w27",
      page: "Rendelések",
      tags: ["html", "mockup"],
      status: "superseded",
      createdAt: "2026-12-11T20:10:00.000Z",
      rounds: [{ n: 1, at: "2026-12-11T20:10:00.000Z", summary: "Invalid bundle" }],
      options: [],
      markers: [],
      comments: [],
      kind: "html",
      panes: [
        {
          id: "a",
          label: "Hibás csomag",
          bundle: {
            id: "r-invalid-html-a",
            flavor: "mockup",
            entry: "index.html",
            files: { "index.html": "blob:https://example.invalid/not-allowed" },
            widths: [390, 768, 1280],
          },
        },
      ],
    }
    entriesByReview["r-invalid-html"] = {
      a: { path: "index.html", url: "blob:https://example.invalid/not-allowed" },
    }

    const snapshot = {
      ...parsedSnapshot,
      reviews: [...uploadedReviews, invalidReview, ...remainingReviews],
    }

    return {
      events: () => snapshotResponse(snapshot),
      config: () => Response.json({ htmlOrigin, entriesByReview }),
      log: (url) => ({ url, htmlOrigin, reviewIds }),
    }
  })
}
