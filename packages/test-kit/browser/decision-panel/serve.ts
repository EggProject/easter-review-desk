// The fixture view of the decision panel suite: it seeds the fixture items through the real intake
// and lifecycle handlers, serves the built web app, and hands the page the snapshot of the item set
// it asks for. Writes from the page are forwarded to the same real handlers.

import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { writeFixtureProject } from "./fixture-source.ts"
import {
  AGENT_COMMENT,
  CLOCK,
  IMAGE,
  ITEMS,
  ROUND_NOTE,
  SETS,
  imageBytes,
  itemNamed,
  type UploadMeta,
} from "./fixture-data.ts"
import { readStoredState, snapshotFrom, type SnapshotEntry, type StoredState } from "./snapshot.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const intakeUrl = process.env["REVIEW_DESK_INTAKE_URL"]
if (intakeUrl === undefined) throw new Error("REVIEW_DESK_INTAKE_URL is missing")

const ids = new Map<string, string>()
const seededComments = new Map<string, ReadonlyArray<unknown>>()

function itemId(name: string): string {
  const id = ids.get(name)
  if (id === undefined) throw new Error(`no uploaded fixture item: ${name}`)
  return id
}

function readReviewId(value: unknown): string {
  if (typeof value !== "object" || value === null) throw new Error("the upload answer is not an object")
  const entry = Object.entries(value).find(([key]) => key === "reviewId")
  if (entry === undefined || typeof entry[1] !== "string") throw new Error("the upload answer has no review id")
  return entry[1]
}

async function upload(meta: UploadMeta, withPicture: boolean): Promise<string> {
  const form = new FormData()
  form.set("meta", JSON.stringify(meta))
  if (withPicture) form.set("file", new Blob([imageBytes()], { type: "image/png" }), IMAGE)
  const response = await fetch(new URL("/api/reviews/", intakeUrl).href, {
    method: "POST",
    headers: { "X-Review-Desk": "1" },
    body: form,
  })
  if (!response.ok)
    throw new Error(`the intake refused the upload: ${String(response.status)} ${await response.text()}`)
  return readReviewId(await response.json())
}

async function postJson(path: string, body: unknown): Promise<unknown> {
  const response = await fetch(new URL(path, intakeUrl).href, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!response.ok)
    throw new Error(`the server refused ${path}: ${String(response.status)} ${await response.text()}`)
  return await response.json()
}

for (const item of ITEMS) {
  ids.set(item.name, await upload(item.meta, item.meta.kind === "variants"))
}

await postJson(`/api/reviews/${encodeURIComponent(itemId("r-rounds"))}/decisions`, {
  outcome: "accepted-with-changes",
  note: ROUND_NOTE,
})
const agentComment = await postJson(`/api/reviews/${encodeURIComponent(itemId("r-comment"))}/comments`, {
  author: "agent",
  text: AGENT_COMMENT,
})
// The read path this suite reaches carries no comments, so the seeded answer is kept here.
seededComments.set("r-comment", [agentComment])

const tmpRoot = await mkdtemp(join(tmpdir(), "decision-panel-fixture-"))
function cleanup(): void {
  rmSync(tmpRoot, { recursive: true, force: true })
}
process.on("exit", cleanup)
process.once("SIGTERM", () => {
  process.exit(0)
})
process.once("SIGINT", () => {
  process.exit(0)
})
const outDir = await writeFixtureProject(tmpRoot, webFolder, CLOCK)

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

async function storedState(name: string): Promise<StoredState> {
  const response = await fetch(
    new URL(`/fixture/state/${encodeURIComponent(itemId(name))}`, intakeUrl).href
  )
  if (!response.ok) throw new Error(`the server did not read the item: ${String(response.status)}`)
  return readStoredState(await response.json())
}

function cookieValue(header: string, name: string): string | undefined {
  const entry = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
  return entry === undefined ? undefined : decodeURIComponent(entry.slice(name.length + 1))
}

async function serveSnapshot(request: Request): Promise<Response> {
  const setName = cookieValue(request.headers.get("cookie") ?? "", "deck-set")
  const names = (setName === undefined ? undefined : SETS[setName]) ?? ITEMS.map((item) => item.name)
  const entries: SnapshotEntry[] = []
  for (const name of names) {
    entries.push({
      item: itemNamed(name),
      state: await storedState(name),
      comments: seededComments.get(name) ?? [],
    })
  }
  const event = `{"kind":"snapshot","state":${JSON.stringify(snapshotFrom(entries))}}`
  return new Response(`event: message\ndata: ${event}\n\n`, {
    headers: { "content-type": "text/event-stream" },
  })
}

async function forward(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const headers = new Headers(request.headers)
  headers.delete("host")
  const body =
    request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer()
  return await fetch(new URL(url.pathname + url.search, intakeUrl).href, {
    method: request.method,
    headers,
    body,
  })
}

const refusedDecisionIds = new Set<string>()
const refusedCommentIds = new Set<string>()
const refusedHeldDecisionIds = new Set<string>()
const unreadableDecisionIds = new Set<string>()
const unreadableCommentIds = new Set<string>()
let heldCommentReleased = false
let heldCommentPending = 0
let heldCommentResolvers: Array<() => void> = []
let heldDecisionReleased = false
let heldDecisionPending = 0
let heldDecisionResolvers: Array<() => void> = []

function refuseOnce(seen: Set<string>, reviewId: string, refusal: () => Response): Response | undefined {
  if (seen.has(reviewId)) return undefined
  seen.add(reviewId)
  return refusal()
}

async function holdComment(): Promise<void> {
  if (heldCommentReleased) return
  heldCommentPending += 1
  await new Promise<void>((resolve) => {
    heldCommentResolvers.push(resolve)
  })
  heldCommentPending -= 1
}

function releaseHeldComment(): void {
  heldCommentReleased = true
  for (const resolve of heldCommentResolvers) resolve()
  heldCommentResolvers = []
}

async function holdDecision(): Promise<void> {
  if (heldDecisionReleased) return
  heldDecisionPending += 1
  await new Promise<void>((resolve) => {
    heldDecisionResolvers.push(resolve)
  })
  heldDecisionPending -= 1
}

function releaseHeldDecision(): void {
  heldDecisionReleased = true
  for (const resolve of heldDecisionResolvers) resolve()
  heldDecisionResolvers = []
}

async function handleFetch(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (url.pathname === "/fixture/comment-gate" && request.method === "GET") {
    return new Response(heldCommentPending > 0 ? "held" : "idle")
  }
  if (url.pathname === "/fixture/comment-gate/release" && request.method === "POST") {
    releaseHeldComment()
    return new Response("released")
  }
  if (url.pathname === "/fixture/decision-gate" && request.method === "GET") {
    return new Response(heldDecisionPending > 0 ? "held" : "idle")
  }
  if (url.pathname === "/fixture/decision-gate/release" && request.method === "POST") {
    releaseHeldDecision()
    return new Response("released")
  }
  const match = /^\/api\/reviews\/([^/]+)\/(decisions|comments)$/.exec(url.pathname)
  if (request.method === "POST" && match !== null) {
    const reviewId = decodeURIComponent(match[1] ?? "")
    if (match[2] === "decisions") {
      if (reviewId === itemId("r-refusal-decision")) {
        const refusal = refuseOnce(refusedDecisionIds, reviewId, () =>
          Response.json({ _tag: "Refused", reason: "status" }, { status: 409 })
        )
        if (refusal !== undefined) return refusal
      }
      if (reviewId === itemId("r-unreadable-decision")) {
        const refusal = refuseOnce(unreadableDecisionIds, reviewId, () =>
          new Response("not a refusal body", { status: 409 })
        )
        if (refusal !== undefined) return refusal
      }
      if (reviewId === itemId("r-held-decision")) {
        await holdDecision()
        const refusal = refuseOnce(refusedHeldDecisionIds, reviewId, () =>
          Response.json({ _tag: "Refused", reason: "status" }, { status: 409 })
        )
        if (refusal !== undefined) return refusal
      }
    }
    if (match[2] === "comments") {
      if (reviewId === itemId("r-refusal-comment")) {
        const refusal = refuseOnce(refusedCommentIds, reviewId, () =>
          Response.json({ _tag: "Refused", reason: "author" }, { status: 409 })
        )
        if (refusal !== undefined) return refusal
      }
      if (reviewId === itemId("r-unreadable-comment")) {
        const refusal = refuseOnce(unreadableCommentIds, reviewId, () =>
          new Response("not a refusal body", { status: 409 })
        )
        if (refusal !== undefined) return refusal
      }
      if (reviewId === itemId("r-held-comment")) await holdComment()
    }
  }
  return forward(request)
}

const index = Bun.file(join(outDir, "index.html"))
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: {
    "/": { GET: () => new Response(index) },
    "/api/events": { GET: (request) => serveSnapshot(request) },
    ...(await fileRoutes(join(outDir, "assets"), "/assets")),
  },
  fetch: (request) => handleFetch(request),
})

console.log(JSON.stringify({ url: server.url.origin, reviews: Object.fromEntries(ids) }))
