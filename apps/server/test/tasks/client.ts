import { WorkingTask } from "@easter-review-desk/http-contract/tasks/tasks"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { form, json, uploadHeaders } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { textItem } from "../reviews/marks/samples.ts"

export const sentAt = "2026-01-03T10:00:00.000Z"
export const answeredAt = "2026-01-03T10:01:00.000Z"
export const actedAt = "2026-01-03T10:02:00.000Z"
export const followedAt = "2026-01-03T10:03:00.000Z"
export const later = "2026-01-03T17:03:00.000Z"
export const question = "Miért került lejjebb?"
export const reply = "Az ár alatt fér el."
export const acceptedNote = "Most jó."

export const taskPath = (taskId: string) => `/api/tasks/${encodeURIComponent(taskId)}`
export const reviewPath = (reviewId: string) => `/api/reviews/${reviewId}`

const requestJson = (method: string, value?: unknown) => ({
  method, headers: { "content-type": "application/json" },
  ...(value === undefined ? {} : { body: JSON.stringify(value) }),
})

export const taskClient = (origin: string) => {
  const request = (path: string, at: string, init?: RequestInit) => Effect.promise(() => {
    const headers = new Headers(init?.headers)
    headers.set("x-test-clock", at)
    return fetch(new URL(path, origin), { ...init, headers })
  })
  const readJson = Effect.fnUntraced(function* (path: string, at: string, init?: RequestInit) {
    const response = yield* request(path, at, init)
    const result = yield* json(response)
    expect(response.status, `${init?.method ?? "GET"} ${path}: ${JSON.stringify(result)}`).toBe(200)
    return result
  })
  const post = (path: string, at: string, body?: unknown) => readJson(path, at, requestJson("POST", body))
  return {
    request, post,
    send: (at: string, id?: string, summary?: string) =>
      readJson("/api/reviews", at, { method: "POST", headers: uploadHeaders, body: form({ ...textItem, reviewId: id, summary }) }),
    comment: (id: string, author: "agent" | "user", text: string, at: string) =>
      post(`${reviewPath(id)}/comments`, at, { author, text }),
    decide: (id: string, at: string, note = acceptedNote, outcome = "accepted") =>
      post(`${reviewPath(id)}/decisions`, at, { outcome, note }),
    review: (id: string, at: string) => readJson(reviewPath(id), at),
    follow: (id: string, at: string) => post("/api/tasks", at, { reviewId: id }),
    read: (id: string, at: string) => readJson(taskPath(id), at),
    cancel: (id: string, at: string) => post(`${taskPath(id)}/cancel`, at),
    expectCancelConflict: Effect.fnUntraced(function* (id: string, at: string) {
      const response = yield* request(`${taskPath(id)}/cancel`, at, requestJson("POST"))
      expect(response.status, id).toBe(409)
      expect(yield* json(response)).toStrictEqual({ _tag: "Refused", reason: "status" })
    }),
  }
}

export const working = (taskId: string, createdAt: string) => ({
  taskId, title: textItem.title, createdAt, lastUpdatedAt: createdAt, expiresAt: null, pollInterval: 30000, status: "working",
} as const satisfies typeof WorkingTask.Type)

export const expectWorking = (actual: unknown, taskId: string, at: string, label: string) => {
  expect(actual, `${label} working task`).toStrictEqual(working(taskId, at))
  return Schema.decodeUnknownSync(WorkingTask)(actual)
}

export const ownerComment = (id: string) => ({ id: `c-${id}-1`, author: "user", text: question, at: answeredAt })

