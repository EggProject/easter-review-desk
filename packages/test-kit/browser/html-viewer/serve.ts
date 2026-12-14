import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { extname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { writeFixtureProject } from "./fixture-source.ts"
import { buildStoredZip, readStoredZip, SAMPLE_SPECS, type SampleBundleSpec } from "./samples.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const tmpRoot = await mkdtemp(join(tmpdir(), "html-viewer-fixture-"))
const zipFolder = join(tmpRoot, "zips")
await mkdir(zipFolder, { recursive: true })
const outDir = await writeFixtureProject(tmpRoot, webFolder)

const servers: Array<ReturnType<typeof Bun.serve>> = []
let stopped = false

function stop() {
  if (stopped) return
  stopped = true
  for (const server of servers) {
    void server.stop(true)
  }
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

const storedArchives = new Map<string, Map<string, Uint8Array>>()
for (const spec of SAMPLE_SPECS) {
  const allFiles = spec.panes.flatMap((pane) => pane.files)
  const zipBytes = buildStoredZip(allFiles)
  const zipPath = join(zipFolder, `${spec.reviewId}.zip`)
  await writeFile(zipPath, zipBytes)
  const loaded = await readFile(zipPath)
  storedArchives.set(`${spec.reviewId}/1`, readStoredZip(loaded))
}

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html;charset=utf-8",
  ".css": "text/css;charset=utf-8",
  ".js": "application/javascript;charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain;charset=utf-8",
}

function contentTypeFor(path: string): string {
  return MIME_BY_EXT[extname(path).toLowerCase()] ?? "application/octet-stream"
}

const htmlServer = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: (request) => {
    if (request.method !== "GET") {
      return new Response(null, { status: 405 })
    }
    const url = new URL(request.url)
    const match = /^\/html\/([^/]+)\/([1-9]\d*)\/(.+)$/.exec(url.pathname)
    if (match === null) {
      return new Response(null, { status: 404 })
    }
    const reviewId = match[1]
    const round = match[2]
    const rawPath = match[3]
    if (reviewId === undefined || round === undefined || rawPath === undefined) {
      return new Response(null, { status: 404 })
    }
    const path = decodeURIComponent(rawPath)
    if (path.includes("..")) {
      return new Response(null, { status: 404 })
    }
    const archive = storedArchives.get(`${reviewId}/${round}`)
    const bytes = archive?.get(path)
    if (bytes === undefined) {
      return new Response(null, { status: 404 })
    }
    return new Response(Buffer.from(bytes), {
      headers: {
        "content-type": contentTypeFor(path),
        "content-security-policy": "sandbox allow-scripts",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        vary: "Sec-Fetch-Dest",
      },
    })
  },
})
servers.push(htmlServer)

const htmlOrigin = htmlServer.url.origin

interface RawSnapshot {
  reviews: Record<string, unknown>[]
  [key: string]: unknown
}

function isRawSnapshot(value: unknown): value is RawSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    "reviews" in value &&
    Array.isArray(value.reviews)
  )
}

function reviewFromSpec(spec: SampleBundleSpec): Record<string, unknown> {
  return {
    id: spec.reviewId,
    title: spec.title,
    question: spec.question,
    issueKey: "SHOP-101",
    sessionId: "s-w27",
    page: "Rendelések",
    tags: ["html", spec.flavor],
    status: "waiting-user",
    createdAt: "2026-12-11T20:15:00.000Z",
    rounds: [
      {
        n: 1,
        at: "2026-12-11T20:15:00.000Z",
        summary: spec.title,
      },
    ],
    options: [],
    markers: [],
    comments: [],
    kind: "html",
    panes: spec.panes.map((pane) => {
      const prefix =
        pane.folder === "" || pane.folder === "."
          ? ""
          : `${pane.folder.replace(/\/+$/, "")}/`
      return {
        id: pane.id,
        label: pane.label,
        bundle: {
          id: `${spec.reviewId}-${pane.id}`,
          flavor: spec.flavor,
          entry: pane.entry,
          files: Object.fromEntries(
            pane.files.map((file) => {
              const rel = file.path.startsWith(prefix)
                ? file.path.slice(prefix.length)
                : file.path
              return [rel, `/html/${spec.reviewId}/1/${file.path}`]
            })
          ),
          widths: [...spec.widths],
        },
      }
    }),
  }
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

const snapshot = {
  ...parsedSnapshot,
  reviews: [...SAMPLE_SPECS.map(reviewFromSpec), invalidReview, ...remainingReviews],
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
        Response.json({ htmlOrigin }),
    },
    "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
    ...(await fileRoutes(join(outDir, "assets"), "/assets")),
  },
  fetch: () => new Response(null, { status: 404 }),
})
servers.push(deskServer)

console.log(JSON.stringify({ url: deskServer.url.origin, htmlOrigin }))
