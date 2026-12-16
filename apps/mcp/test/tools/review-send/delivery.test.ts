import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { deliverReview } from "../../../src/tools/review-send/delivery.ts"
import { windowError } from "../../../src/window/control/protocol.ts"

const window = { address: "http://127.0.0.1:8000", profile: "/tmp/unused-profile", extensionPath: "/tmp/unused-extension" }

it.effect("uses the saved ID for a first window and returns opened without waiting for notification", () =>
  Effect.promise(async () => {
    const result = await deliverReview(() => Promise.reject(new Error("Unexpected request")), window, "saved#1", (options) => {
      expect(options.address).toBe("http://127.0.0.1:8000/?review=saved%231")
      return Promise.resolve("opened")
    })
    expect(result).toEqual({ delivery: "opened", warnings: [] })
  }))

it.effect("uses only the notification confirmed for the saved item", () =>
  Effect.promise(async () => {
    const result = await deliverReview((path, init) => {
      expect(path).toBe("/api/events/arrival/saved%231")
      expect(init?.method).toBe("GET")
      return Promise.resolve(Response.json({ reviewId: "another-item", status: "granted", notified: true }))
    }, window, "saved#1", () => Promise.resolve("already-open"))
    expect(result).toMatchObject({ delivery: "neither", warnings: ["Az értesítés eredménye nem érhető el. Az értesítés másik tételhez tartozik."] })
  }))

it.effect("returns neither with both reasons if Chrome is absent and the outcome request fails", () =>
  Effect.promise(async () => {
    const result = await deliverReview(
      () => Promise.resolve(new Response(null, { status: 500 })), window, "saved",
      () => Promise.resolve(windowError("Chrome is missing.")),
    )
    expect(result).toEqual({ delivery: "neither", warnings: [
      "Chrome is missing.", "Az értesítés eredménye nem érhető el. HTTP 500",
    ] })
  }))
