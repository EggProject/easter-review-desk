import { ArrivalResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Schema } from "effect"

export type ArrivalOutcome = typeof ArrivalResult.Type

export const decodeArrivalOutcome = Schema.decodeUnknownSync(ArrivalResult)
const decodeUpload = Schema.decodeUnknownSync(Schema.Struct({ reviewId: Schema.String }))
const decodeService = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))

export const arrivalTitle = "Lapozó nyíl a termék-körhintán"
export const arrivalSession = "worker-27"

export function serviceUrl(line: unknown): string {
  return decodeService(line).url
}

export async function sendReview(serviceUrl: string, meta: UploadMeta): Promise<string> {
  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  const response = await fetch(`${serviceUrl}/api/reviews/`, {
    method: "POST",
    headers: { "x-review-desk": "1" },
    body,
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`Review upload failed (${String(response.status)}): ${text}`)
  const parsed: unknown = JSON.parse(text)
  return decodeUpload(parsed).reviewId
}

export function textReview(
  title: string,
  sessionId: string,
  reviewId?: string
): UploadMeta {
  return {
    kind: "text",
    title,
    sessionId,
    issueKey: "SHOP-101",
    page: "Termékkártya",
    question: "Melyik nyíl maradjon a termékkártyán?",
    tags: ["nyíl"],
    before: { label: "Előtte", text: "Korábbi nyíl" },
    after: { label: "Utána", text: "Lapozó nyíl" },
    ...(reviewId === undefined ? {} : { reviewId }),
  }
}

export async function readArrivalOutcome(
  serviceUrl: string,
  reviewId: string,
  signal?: AbortSignal
): Promise<ArrivalOutcome> {
  const response = await fetch(
    `${serviceUrl}/probe/arrival-outcome?reviewId=${encodeURIComponent(reviewId)}`,
    { signal }
  )
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`Arrival outcome unavailable (${String(response.status)}): ${text}`)
  }
  const parsed: unknown = JSON.parse(text)
  return decodeArrivalOutcome(parsed)
}

export async function useArrivalTestClock(serviceUrl: string): Promise<void> {
  const response = await fetch(`${serviceUrl}/probe/use-test-clock`, { method: "POST" })
  if (!response.ok) {
    throw new Error(`Arrival test clock failed (${String(response.status)}): ${await response.text()}`)
  }
}

export async function advanceArrivalClock(
  serviceUrl: string, reviewId: string, milliseconds: number
): Promise<ArrivalOutcome | undefined> {
  const url = new URL("/probe/advance-clock", serviceUrl)
  url.search = new URLSearchParams({ reviewId, milliseconds: String(milliseconds) }).toString()
  const response = await fetch(url, { method: "POST" })
  if (response.status === 202) return undefined
  if (!response.ok) {
    throw new Error(`Arrival clock advance failed (${String(response.status)}): ${await response.text()}`)
  }
  return decodeArrivalOutcome(await response.json())
}
