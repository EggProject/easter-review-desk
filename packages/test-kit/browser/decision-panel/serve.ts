import { staticRoutes } from "../../../../scripts/browser/assets.ts"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { config } from "@easter-review-desk/browser-harness/config"
// The fixture view of the decision panel suite: it seeds the fixture items through the real intake
// and lifecycle handlers, serves the built web app, and hands the page the snapshot of the item set
// it asks for. Writes from the page are forwarded to the same real handlers.

import {
  AGENT_COMMENT,
  IMAGE,
  ITEMS,
  ROUND_NOTE,
  SETS,
  imageBytes,
  itemNamed,
  type UploadMeta,
} from "./fixture-data.ts"
import { readStoredState, snapshotFrom, type SnapshotEntry, type StoredState } from "./snapshot.ts"

const intakeUrl = process.env["REVIEW_DESK_INTAKE_URL"]
if (intakeUrl === undefined) throw new Error("REVIEW_DESK_INTAKE_URL is missing")

const ids = new Map<string, string>()
const commentsByReview = new Map<string, ReadonlyArray<unknown>>()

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
  const response = await fetch(new URL(`${reviewsRoutes.upload}/`, intakeUrl).href, {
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

await postJson(reviewsRoutes.decide.replace(":reviewId", encodeURIComponent(itemId("r-rounds"))), {
  outcome: "accepted-with-changes",
  note: ROUND_NOTE,
})
const agentComment = await postJson(reviewsRoutes.comment.replace(":reviewId", encodeURIComponent(itemId("r-comment"))), {
  author: "agent",
  text: AGENT_COMMENT,
})
// The read path this suite reaches carries no comments, so the seeded answer is kept here.
commentsByReview.set(itemId("r-comment"), [agentComment])

process.once("SIGTERM", () => {
  process.exit(0)
})
process.once("SIGINT", () => {
  process.exit(0)
})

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
      comments: commentsByReview.get(itemId(name)) ?? [],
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
const commentHeld = Promise.withResolvers<undefined>()
let heldCommentReleased = false
let heldCommentPending = 0
let heldCommentResolvers: Array<() => void> = []
const decisionHeld = Promise.withResolvers<undefined>()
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
  commentHeld.resolve(undefined)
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
  decisionHeld.resolve(undefined)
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
    if (url.searchParams.has("wait")) await commentHeld.promise
    return new Response(heldCommentPending > 0 ? "held" : "idle")
  }
  if (url.pathname === "/fixture/comment-gate/release" && request.method === "POST") {
    releaseHeldComment()
    return new Response("released")
  }
  if (url.pathname === "/fixture/decision-gate" && request.method === "GET") {
    if (url.searchParams.has("wait")) await decisionHeld.promise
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
      const response = await forward(request)
      if (response.ok) {
        // EventSource reconnects after each finite snapshot. Include acknowledged writes.
        const saved: unknown = await response.clone().json()
        commentsByReview.set(reviewId, [...commentsByReview.get(reviewId) ?? [], saved])
      }
      return response
    }
  }
  return forward(request)
}

const server = Bun.serve({
  hostname: config.fixtures.host,
  port: config.fixtures.port,
  routes: {
    ...staticRoutes("decision-panel"),
    [eventsRoutes.stream]: { GET: (request) => serveSnapshot(request) },
  },
  fetch: (request) => handleFetch(request),
})

console.log(JSON.stringify({ url: server.url.origin, reviews: Object.fromEntries(ids) }))
