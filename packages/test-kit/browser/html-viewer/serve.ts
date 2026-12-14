import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { writeFixtureProject } from "./fixture-source.ts"
import { buildStoredZip, SAMPLE_SPECS, type SampleBundleSpec } from "./samples.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const tmpRoot = await mkdtemp(join(tmpdir(), "html-viewer-fixture-"))
const outDir = await writeFixtureProject(tmpRoot, webFolder)

const servers: Array<ReturnType<typeof Bun.serve>> = []
let htmlService: StartedService | undefined
let stopped = false

function stop() {
  if (stopped) return
  stopped = true
  for (const server of servers) {
    void server.stop(true)
  }
  void htmlService?.stop()
  rmSync(tmpRoot, { recursive: true, force: true })
}
process.on("exit", stop)
process.on("SIGTERM", () => {
  stop()
  process.exit(0)
})
process.on("SIGINT", () => {
  stop()
  process.exit(0)
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isHtmlServiceLine(value: unknown): value is { desk: string; entry: string } {
  return (
    isRecord(value) &&
    typeof value.desk === "string" &&
    typeof value.entry === "string"
  )
}

function isUploadResponse(value: unknown): value is { reviewId: string; round: number } {
  return (
    isRecord(value) &&
    typeof value.reviewId === "string" &&
    typeof value.round === "number"
  )
}

interface StoredMediaFile {
  readonly path: string
  readonly name: string
  readonly hash: string
}

interface StoredHtmlState {
  readonly label: string
  readonly folder: string
  readonly entry: string
}

interface StoredRound {
  readonly n: number
  readonly at: string
  readonly summary: string
}

interface StoredHtmlReview {
  readonly id: string
  readonly title: string
  readonly question: string
  readonly issueKey: string
  readonly sessionId: string
  readonly page: string
  readonly tags: readonly string[]
  readonly status: string
  readonly n: number
  readonly at: string
  readonly summary: string
  readonly html: {
    readonly flavor: "mockup" | "prototype"
    readonly widths: readonly number[]
    readonly states: readonly StoredHtmlState[]
  }
  readonly media: {
    readonly files: readonly StoredMediaFile[]
  }
  readonly rounds: readonly StoredRound[]
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === "number")
}

function isStoredMediaFile(value: unknown): value is StoredMediaFile {
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    typeof value.name === "string" &&
    typeof value.hash === "string"
  )
}

function isStoredHtmlState(value: unknown): value is StoredHtmlState {
  return (
    isRecord(value) &&
    typeof value.label === "string" &&
    typeof value.folder === "string" &&
    typeof value.entry === "string"
  )
}

function isStoredRound(value: unknown): value is StoredRound {
  return (
    isRecord(value) &&
    typeof value.n === "number" &&
    typeof value.at === "string" &&
    typeof value.summary === "string"
  )
}

function isStoredHtmlReview(value: unknown): value is StoredHtmlReview {
  if (!isRecord(value)) return false
  if (
    typeof value.id !== "string" ||
    typeof value.title !== "string" ||
    typeof value.question !== "string" ||
    typeof value.issueKey !== "string" ||
    typeof value.sessionId !== "string" ||
    typeof value.page !== "string" ||
    !isStringArray(value.tags) ||
    typeof value.status !== "string" ||
    typeof value.n !== "number" ||
    typeof value.at !== "string" ||
    typeof value.summary !== "string"
  ) {
    return false
  }
  if (!isRecord(value.html) || !isRecord(value.media) || !Array.isArray(value.rounds)) {
    return false
  }
  const flavor = value.html.flavor
  if (flavor !== "mockup" && flavor !== "prototype") return false
  if (
    !isNumberArray(value.html.widths) ||
    !Array.isArray(value.html.states) ||
    !value.html.states.every(isStoredHtmlState)
  ) {
    return false
  }
  if (!Array.isArray(value.media.files) || !value.media.files.every(isStoredMediaFile)) {
    return false
  }
  return value.rounds.every(isStoredRound)
}

interface RawSnapshot {
  reviews: Record<string, unknown>[]
  [key: string]: unknown
}

function isRawSnapshot(value: unknown): value is RawSnapshot {
  return (
    isRecord(value) &&
    "reviews" in value &&
    Array.isArray(value.reviews) &&
    value.reviews.every(isRecord)
  )
}

function normalizeFolderPrefix(folder: string): string {
  return folder === "" || folder === "." ? "" : `${folder.replace(/\/+$/, "")}/`
}

async function uploadSpec(
  deskOrigin: string,
  spec: SampleBundleSpec
): Promise<StoredHtmlReview> {
  const allFiles = spec.panes.flatMap((pane) => pane.files)
  const zipBytes = buildStoredZip(allFiles)
  const body = new FormData()
  body.set(
    "meta",
    JSON.stringify({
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
  )
  body.append(
    "file",
    new Blob([Buffer.from(zipBytes)], { type: "application/zip" }),
    `${spec.reviewId}.zip`
  )

  const uploadResponse = await fetch(new URL("/api/reviews/", deskOrigin), {
    method: "POST",
    headers: { "x-review-desk": "1" },
    body,
  })
  const uploadResult: unknown = await uploadResponse.json()
  if (!uploadResponse.ok || !isUploadResponse(uploadResult)) {
    throw new Error(
      `Failed HTML bundle upload for ${spec.reviewId}: ${String(uploadResponse.status)} ${JSON.stringify(uploadResult)}`
    )
  }

  const stateResponse = await fetch(
    new URL(`/fixture/state/${encodeURIComponent(uploadResult.reviewId)}`, deskOrigin)
  )
  const stateResult: unknown = await stateResponse.json()
  if (!stateResponse.ok || !isStoredHtmlReview(stateResult)) {
    throw new Error(
      `Failed stored state read for ${uploadResult.reviewId}: ${String(stateResponse.status)}`
    )
  }
  return stateResult
}

function snapshotReviewFromStored(
  stored: StoredHtmlReview,
  htmlOrigin: string
): {
  review: Record<string, unknown>
  entryUrls: Partial<Record<"a" | "b", string>>
} {
  const sideIds = ["a", "b"] as const
  const entryUrls: Partial<Record<"a" | "b", string>> = {}

  const panes = stored.html.states.map((state, index) => {
    const id = sideIds[index]
    if (id === undefined) {
      throw new Error(`Invalid stored HTML pane index ${String(index)} for ${stored.id}`)
    }
    const prefix = normalizeFolderPrefix(state.folder)
    const entryPath = `${prefix}${state.entry}`
    if (!stored.media.files.some((file) => file.path === entryPath)) {
      throw new Error(`Missing stored entry ${entryPath} for ${stored.id}`)
    }
    entryUrls[id] = new URL(
      `/html/${encodeURIComponent(stored.id)}/${String(stored.n)}/${entryPath}`,
      htmlOrigin
    ).href

    return {
      id,
      label: state.label,
      bundle: {
        id: `${stored.id}/${String(stored.n)}/${id}`,
        flavor: stored.html.flavor,
        entry: state.entry,
        files: Object.fromEntries(
          stored.media.files
            .filter((file) => file.path.startsWith(prefix))
            .map((file) => [
              file.path.slice(prefix.length),
              `/api/media/${encodeURIComponent(file.name)}`,
            ])
        ),
        widths: [...stored.html.widths],
      },
    }
  })

  return {
    review: {
      id: stored.id,
      title: stored.title,
      question: stored.question,
      issueKey: stored.issueKey,
      sessionId: stored.sessionId,
      page: stored.page,
      tags: [...stored.tags],
      status: stored.status,
      createdAt: stored.at,
      rounds: stored.rounds.map((round) => ({
        n: round.n,
        at: round.at,
        summary: round.summary,
      })),
      options: [],
      markers: [],
      comments: [],
      kind: "html",
      panes,
    },
    entryUrls,
  }
}

let htmlOrigin = ""
const uploadedReviews: Array<Record<string, unknown>> = []
const reviewIds: Record<string, string> = {}
const entryUrlsByReview: Record<string, Partial<Record<"a" | "b", string>>> = {}

try {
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
  htmlOrigin = new URL(htmlService.line.entry).origin

  for (const spec of SAMPLE_SPECS) {
    const stored = await uploadSpec(deskOrigin, spec)
    const { review, entryUrls } = snapshotReviewFromStored(stored, htmlOrigin)
    uploadedReviews.push(review)
    reviewIds[spec.reviewId] = stored.id
    entryUrlsByReview[stored.id] = entryUrls
  }
} catch (error) {
  stop()
  throw error
}

const rawText = await Bun.file(
  new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
).text()
const parsedSnapshot: unknown = JSON.parse(rawText)
if (!isRawSnapshot(parsedSnapshot)) {
  stop()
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
entryUrlsByReview["r-invalid-html"] = {
  a: "blob:https://example.invalid/not-allowed",
}

const snapshot = {
  ...parsedSnapshot,
  reviews: [...uploadedReviews, invalidReview, ...remainingReviews],
}

const snapshotEvent = `{"kind":"snapshot","state":${JSON.stringify(snapshot)}}`
const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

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

const index = Bun.file(join(outDir, "index.html"))
const deskServer = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: {
    "/": { GET: () => new Response(index) },
    "/api/events": {
      GET: () =>
        new Response(event, {
          headers: { "content-type": "text/event-stream" },
        }),
    },
    "/fixture/config": {
      GET: () =>
        Response.json({ htmlOrigin, entryUrlsByReview }),
    },
    "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
    ...(await fileRoutes(join(outDir, "assets"), "/assets")),
  },
  fetch: () => new Response(null, { status: 404 }),
})
servers.push(deskServer)

console.log(JSON.stringify({ url: deskServer.url.origin, htmlOrigin, reviewIds }))
