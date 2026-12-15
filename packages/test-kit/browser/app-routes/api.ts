import { createHash } from "node:crypto"
import { Schema } from "effect"
import type { Outcome } from "@easter-review-desk-mcp/contract/domain/review"
import { DecisionDetail } from "@easter-review-desk-mcp/contract/http/queries/shapes"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import type { SubmitRequest } from "@easter-review-desk-mcp/contract/http/submissions/requests"
import { zipBytes } from "./zip.ts"

const UploadAnswer = Schema.Struct({ reviewId: Schema.String, round: Schema.Number })
const DecisionAnswer = Schema.Struct({ id: Schema.String, note: Schema.String, outcome: Schema.String, reviewId: Schema.String })
const SnapshotAnswer = Schema.Struct({
  id: Schema.String,
  kind: Schema.String,
  title: Schema.String,
  question: Schema.String,
  status: Schema.String,
  sessionId: Schema.String,
})
const SnapshotAnswerAll = Schema.Struct({ reviews: Schema.Array(SnapshotAnswer) })
const SnapshotList = Schema.Struct({ state: SnapshotAnswerAll })

const decodeUpload = Schema.decodeUnknownSync(UploadAnswer)
const decodeDecision = Schema.decodeUnknownSync(DecisionAnswer)
const decodeSnapshot = Schema.decodeUnknownSync(SnapshotAnswer)
const decodeSnapshotList = Schema.decodeUnknownSync(SnapshotList)
const decodeDetail = Schema.decodeUnknownSync(DecisionDetail)
const decodeSubmission = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))

export const SavedDecision = Schema.Struct({
  id: Schema.String,
  reviewId: Schema.String,
  outcome: Schema.String,
  optionLabel: Schema.String,
  note: Schema.String,
})
export type SavedDecision = typeof SavedDecision.Type
export const decodeSavedDecision = Schema.decodeUnknownSync(SavedDecision)

export interface UploadFile {
  readonly name: string
  readonly bytes: Uint8Array
  readonly type: string
}

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

export function clockHeaders(at: string | undefined): Record<string, string> {
  return at === undefined ? {} : { "x-test-clock": at }
}

export async function setClock(url: string, at: string): Promise<void> {
  const response = await fetch(`${url}/fixture/clock`, {
    method: "POST",
    headers: { "x-test-clock": at },
  })
  if (!response.ok) throw new Error(`clock refusal: ${String(response.status)}`)
}

export async function uploadReview(
  url: string,
  meta: UploadMeta,
  files: readonly UploadFile[] = [],
  at?: string
): Promise<{ readonly reviewId: string; readonly round: number }> {
  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  if (files.length === 1) {
    const [single] = files
    if (single !== undefined) {
      body.append("file", new Blob([Uint8Array.from(single.bytes)], { type: single.type }), single.name)
    }
  } else if (files.length > 1) {
    body.append(
      "file",
      new Blob([Uint8Array.from(await zipBytes(files.map((item) => ({ name: item.name, bytes: item.bytes }))))], { type: "application/zip" }),
      "upload.zip"
    )
  }
  const response = await fetch(`${url}/api/reviews/`, {
    method: "POST",
    headers: { "x-review-desk": "1", ...clockHeaders(at) },
    body,
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`upload refused: ${String(response.status)} ${text}`)
  return decodeUpload(JSON.parse(text))
}

export async function postDecision(
  url: string,
  reviewId: string,
  payload: { readonly outcome: Outcome; readonly optionId?: string; readonly note: string },
  at?: string
): Promise<{ readonly id: string; readonly note: string; readonly outcome: string }> {
  const response = await fetch(`${url}/api/reviews/${encodeURIComponent(reviewId)}/decisions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...clockHeaders(at) },
    body: JSON.stringify(payload),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`decision refused: ${String(response.status)} ${text}`)
  return decodeDecision(JSON.parse(text))
}

export async function postComment(
  url: string,
  reviewId: string,
  text: string,
  at?: string
): Promise<unknown> {
  const response = await fetch(`${url}/api/reviews/${encodeURIComponent(reviewId)}/comments`, {
    method: "POST",
    headers: { "content-type": "application/json", ...clockHeaders(at) },
    body: JSON.stringify({ author: "user", text }),
  })
  const body = await response.text()
  if (!response.ok) throw new Error(`comment refused: ${String(response.status)} ${body}`)
  return JSON.parse(body)
}

export async function readReview(url: string, reviewId: string) {
  const response = await fetch(`${url}/api/reviews/${encodeURIComponent(reviewId)}`)
  if (!response.ok) throw new Error(`snapshot refused: ${String(response.status)}`)
  return decodeSnapshot(JSON.parse(await response.text()))
}

export async function readDecisionDetail(url: string, decisionId: string) {
  const response = await fetch(`${url}/api/decisions/${encodeURIComponent(decisionId)}`)
  if (!response.ok) throw new Error(`decision detail refused: ${String(response.status)}`)
  return decodeDetail(JSON.parse(await response.text()))
}

export async function readDeskReviews(url: string) {
  const controller = new AbortController()
  const response = await fetch(`${url}/api/events`, { signal: controller.signal })
  if (!response.ok || response.body === null) throw new Error(`snapshot stream refused: ${String(response.status)}`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      buffer += decoder.decode(chunk.value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue
        const event: unknown = JSON.parse(line.slice("data: ".length))
        if (typeof event === "object" && event !== null && "kind" in event && event.kind === "snapshot") {
          return decodeSnapshotList(event).state.reviews
        }
      }
    }
  } finally {
    controller.abort()
  }
  throw new Error("the snapshot stream ended without a snapshot")
}

export function file(name: string, bytes: Uint8Array, type: string): UploadFile {
  return { name, bytes, type }
}

export async function attemptDecision(
  url: string,
  reviewId: string,
  payload: { readonly outcome: Outcome; readonly optionId?: string; readonly note: string }
): Promise<{ readonly status: number; readonly body: string }> {
  const response = await fetch(`${url}/api/reviews/${encodeURIComponent(reviewId)}/decisions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  })
  return { status: response.status, body: await response.text() }
}

export async function submitSample(
  url: string,
  payload: typeof SubmitRequest.Type,
  at?: string
): Promise<{ readonly id: string }> {
  const response = await fetch(`${url}/api/submissions/`, {
    method: "POST",
    headers: { "content-type": "application/json", ...clockHeaders(at) },
    body: JSON.stringify(payload),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`submission refused: ${String(response.status)} ${text}`)
  return decodeSubmission(JSON.parse(text))
}
