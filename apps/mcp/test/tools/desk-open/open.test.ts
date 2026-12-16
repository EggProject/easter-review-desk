import { it } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { configureServer } from "../../../src/config/server.ts"
import { deskOpen } from "../../../src/tools/desk-open/open.ts"
import { windowError } from "../../../src/window/control/protocol.ts"

const options = { address: "https://desk.example/", profile: "/unused/profile", extensionPath: "/unused/extension" }
const acknowledged = { content: [{ type: "text", text: "Megnyitva." }] }
const noRedirect = () => Promise.reject(new Error("Unexpected redirect"))

it.live.each([
  "", "not a URL", "https://[", "ftp://desk.example", "https:///desk.example",
  "https://desk.example:65536", "https://desk.example/a b",
])(
  "returns ServerAddressInvalid before opening or redirecting for %s", (address) =>
    Effect.promise(async () => {
      const request = configureServer(["--server", address], () => Promise.reject(new Error("Unexpected request")))
      const expected = windowError("ServerAddressInvalid: A szerver címe érvénytelen.")
      expect(await request({})).toEqual(expected)
      const result = await deskOpen({ ...options, address }, { screen: "inbox" }, noRedirect,
        () => { throw new Error("Unexpected window launch") })
      expect(result).toEqual(expected)
    }),
)

it.live.each([
  { address: "http://127.0.0.1:8080/path", launchAddress: "http://127.0.0.1:8080/?screen=inbox" },
  { address: "HTTPS://desk.example:65535?source=test", launchAddress: "https://desk.example:65535/?screen=inbox" },
])("accepts $address in both entry points", ({ address, launchAddress }) =>
  Effect.promise(async () => {
    const addresses: string[] = []
    const response = new Response(null, { status: 204 })
    const request = configureServer(["--server", address], (sentAddress) => {
      addresses.push(sentAddress)
      return Promise.resolve(response)
    })
    expect(await request({})).toBe(response)
    const result = await deskOpen({ ...options, address }, { screen: "inbox" }, noRedirect, (launch) => {
      addresses.push(launch.address)
      return Promise.resolve("opened")
    })
    expect(result).toEqual(acknowledged)
    expect(addresses).toEqual([address, launchAddress])
  }))

it.live("opens an encoded review URL directly and acknowledges without publishing a redirect", () =>
  Effect.promise(async () => {
    const result = await deskOpen(options, { review_id: "r /?#&á" }, noRedirect, (launch) => {
      expect(launch.address).toBe("https://desk.example/?review=r+%2F%3F%23%26%C3%A1")
      return Promise.resolve("opened")
    })
    expect(result).toEqual(acknowledged)
  }))

it.live("uses the redirect endpoint after focus and preserves the acknowledgment", () =>
  Effect.promise(async () => {
    const order: string[] = []
    const result = await deskOpen(options, { screen: "decisions" }, (request, path) => {
      order.push("redirect")
      expect(path).toBe("/api/events/redirect")
      expect(request).toEqual({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: '{"screen":"decisions"}',
      })
      return Promise.resolve(new Response(null, { status: 204 }))
    }, (launch) => {
      order.push("focus")
      expect(launch.address).toBe("https://desk.example/?screen=decisions")
      return Promise.resolve("focused")
    })
    expect(order).toEqual(["focus", "redirect"])
    expect(result).toEqual(acknowledged)
  }))

it.live("forwards the launcher error and returns a typed error for a missing redirect target", () =>
  Effect.promise(async () => {
    const missing = windowError("Hiba: a Review Desk felülete Chrome-ot kíván")
    expect(await deskOpen(options, { screen: "inbox" }, noRedirect, () => Promise.resolve(missing))).toEqual(missing)
    const result = await deskOpen(options, { review_id: "missing" },
      () => Promise.resolve(new Response(null, { status: 404 })), () => Promise.resolve("focused"))
    expect(result).toEqual(windowError("missing: a tétel nem található."))
  }))

it.live("returns a typed error when redirect responds with an unexpected HTTP status", () =>
  Effect.promise(async () => {
    const result = await deskOpen(options, { screen: "decisions" },
      () => Promise.resolve(new Response(null, { status: 503 })), () => Promise.resolve("focused"))
    expect(result).toEqual(windowError("Hiba: az átirányítás sikertelen (HTTP 503)."))
  }))

it.live("passes through the server request error after focusing", () =>
  Effect.promise(async () => {
    const refused = windowError("ServerUnreachable: A szerver nem érhető el. Ok: offline")
    const result = await deskOpen(options, { screen: "decisions" },
      () => Promise.resolve(refused), () => Promise.resolve("focused"))
    expect(result).toBe(refused)
  }))
