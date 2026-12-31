import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { UploadResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { base, form, uploadHeaders } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { image, imageBytes, imageSide, textItem } from "../../../reviews/marks/samples.ts"

export const instant = (minute: number) => `2026-12-14T10:${String(minute).padStart(2, "0")}:00.000Z`
export const question = "Miért került lejjebb?"
export const reply = "Az ár alatt fér el."
export const correction = "A gomb már elfér."
export const note = "Most jó."
export const title = textItem.title
export const waiting = (comments: readonly string[] = []) => ({ status: "waiting-user", comments })
export const answer = (structuredContent: object) => ({ content: [], structuredContent })
export const option = { id: "b", label: "B", description: "Új változat", recommended: true }

export const imageBlob = Effect.map(imageBytes, (bytes) => new Blob([bytes], { type: "image/png" }))

export function stimuli(address: string | { origin: string; cookie: string }, id: string) {
  const path = reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(id))
  const send = async (target: string, minute: number, init?: RequestInit): Promise<unknown> => {
    const headers = new Headers(init?.headers)
    headers.set("x-test-clock", instant(minute))
    if (typeof address !== "string") headers.set("cookie", address.cookie)
    const response = await fetch(new URL(target, typeof address === "string" ? address : address.origin), { ...init, headers })
    const body: unknown = await response.json()
    expect(response.status, JSON.stringify(body)).toBe(200)
    return body
  }
  const submit = async (upload: FormData, minute: number) => Schema.decodeUnknownSync(UploadResponse)(
    await send(reviewsRoutes.upload, minute, { method: "POST", headers: uploadHeaders, body: upload }),
  )
  const change = (route: string, minute: number, body?: object, method = "POST") =>
    send(route.replace(":reviewId", encodeURIComponent(id)), minute, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) })

  return {
    submit,
    text: (minute: number, summary?: string) => submit(form({ ...textItem, reviewId: id, summary, options: [option] }), minute),
    image: (minute: number, bytes: Blob) => submit(form({
      ...base, kind: "single", reviewId: id, sides: [imageSide], options: [option],
    }, [image.path, bytes]), minute),
    snapshot: (minute: number) => send(path, minute),
    comment: (minute: number, author: "user" | "agent", text: string) => change(reviewsRoutes.comment, minute, { author, text }),
    mark: (minute: number, marker: object) => change(reviewsRoutes.saveMark, minute, marker),
    decide: (minute: number, outcome: "accepted" | "accepted-with-changes" = "accepted") =>
      change(reviewsRoutes.decide, minute, { outcome, optionId: "b", note }),
    withdraw: (minute: number) => change(reviewsRoutes.withdraw, minute, { reason: "A terv megváltozott." }),
    frame: (minute: number, frame: string, body: object) => change(reviewsRoutes.setFrameResult.replace(":frameId", encodeURIComponent(frame)), minute, body, "PATCH"),
    finish: (minute: number) => change(reviewsRoutes.finishBatch, minute),
  }
}
