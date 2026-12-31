import { mkdirSync } from "node:fs"
import type { Stack } from "./stack.ts"
import { createReader } from "../../../../scripts/browser/accounts.mts"
import { deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import { Schema } from "effect"

// A text item with an agent mark, its decision and the read back state, through the real HTTP API.
const Uploaded = Schema.decodeUnknownSync(Schema.Struct({ reviewId: Schema.String, round: Schema.Number }))
const Snapshot = Schema.decodeUnknownSync(Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  markers: Schema.Array(Schema.Struct({ note: Schema.String, passage: Schema.optional(Schema.Struct({ quote: Schema.String })) })),
  decision: Schema.optional(Schema.Struct({ outcome: Schema.String, note: Schema.String })),
}))

export const item = {
  sessionId: "docker-session", title: "Docker: szállítási díj", question: "Rendben van a szöveg?",
  issueKey: "DOCKER-1", page: "Kosár", tags: ["docker"], kind: "text",
  before: { label: "Előtte", text: "Old text." }, after: { label: "Utána", text: "New text." },
  markers: [{ author: "agent", n: 1, note: "Ez a szó változott.", x: 0, y: 0, w: 1, h: 1,
    passage: { side: "before", start: 0, end: 3, quote: "Old" } }],
}

export async function sendItem(desk: string, title = item.title) {
  const body = new FormData()
  body.set("meta", JSON.stringify({ ...item, title }))
  const response = await deskFetch(`${desk}/api/reviews/`, { method: "POST", headers: { "x-review-desk": "1" }, body })
  const text = await response.text()
  if (!response.ok) throw new Error(`upload ${String(response.status)} ${text}`)
  return Uploaded(JSON.parse(text))
}

export async function decide(desk: string, reviewId: string) {
  const response = await deskFetch(`${desk}/api/reviews/${encodeURIComponent(reviewId)}/decisions`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ outcome: "accepted", note: "Mehet így." }),
  })
  if (!response.ok) throw new Error(`decision ${String(response.status)} ${await response.text()}`)
}

export async function readItem(desk: string, reviewId: string) {
  const response = await deskFetch(`${desk}/api/reviews/${encodeURIComponent(reviewId)}`)
  if (!response.ok) throw new Error(`read ${String(response.status)}`)
  const { id, title, markers, decision } = Snapshot(await response.json())
  return { id, title, markers: markers.map(({ note, passage }) => ({ note, quote: passage?.quote })), decision }
}

// The host and Docker VM cannot share SQLite's WAL index. Finish seeding before Compose starts.
export function seedReader(stack: Stack) {
  const data = stack.values.get("DATA_DIR")
  if (!data) throw new Error("Missing test data folder")
  mkdirSync(data)
  return { data, reader: createReader(data, stack.desk) }
}
