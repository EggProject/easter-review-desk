import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { deliverReview } from "@easter-review-desk/hyper-transport/mcp/tools/review-send/delivery"

it.effect("returns notified when the open Desk confirms the saved item", () =>
  Effect.promise(async () => {
    const result = await deliverReview((path, init) => {
      expect(path).toBe("/api/events/arrival/saved%231")
      expect(init?.method).toBe("GET")
      return Promise.resolve(Response.json({ reviewId: "saved#1", status: "granted", notified: true }))
    }, "saved#1")
    expect(result).toEqual({ delivery: "notified", warnings: [] })
  }))

it.effect("uses only the notification confirmed for the saved item", () =>
  Effect.promise(async () => {
    const result = await deliverReview(
      () => Promise.resolve(Response.json({ reviewId: "another-item", status: "granted", notified: true })), "saved#1",
    )
    expect(result).toMatchObject({ delivery: "neither", warnings: ["Az értesítés eredménye nem érhető el. Az értesítés másik tételhez tartozik."] })
  }))

it.effect("returns neither with the reason when the outcome request fails", () =>
  Effect.promise(async () => {
    const result = await deliverReview(() => Promise.resolve(new Response(null, { status: 500 })), "saved")
    expect(result).toEqual({ delivery: "neither", warnings: ["Az értesítés eredménye nem érhető el. HTTP 500"] })
  }))
