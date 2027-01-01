import { submissionPath, config as settings } from "../../src/settings.ts"
import { bundlePath, frameBindingPath } from "@easter-review-desk/frame-messages/frame-messages"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { mediaRoutes } from "@easter-review-desk/http-contract/media/group"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { BunFileSystem } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { openFrames } from "../events/frames.ts"
import { uploadBundle } from "../html/bundle.ts"
import { json } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { cartSubmission } from "../submissions/cart.ts"
import { rows } from "../tasks/database.ts"
import { openProcess } from "./process.ts"
import { checkTokenTrust, refused } from "./extension-trust.ts"

const desk = "https://desk.tail.ts.net:8443"
const html = "html.tail.ts.net"
const extensionId = "a".repeat(32)
const extension = `chrome-extension://${extensionId}`
const flags = [`--desk-origin=${desk}`, `--html-origin=https://${html}`]

it.live("enforces Host, write Origin and frame isolation on one production listener", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { request, url, credentials } = yield* openProcess(folder, undefined, flags)
    for (const [path, wrong, valid] of [
      ["/api/auth/get-session", html, new URL(desk).host], ["/mcp", html, new URL(desk).host],
      [frameBindingPath, new URL(desk).host, html], [bundlePath("a", 1, "index.html"), new URL(desk).host, html],
    ] as const) {
      for (const authority of [wrong, "unknown.example"]) {
        yield* refused(yield* request(path, { headers: {
          host: authority, forwarded: "host=" + valid, "x-forwarded-host": valid, "x-forwarded-proto": "https",
        } }), "UntrustedHost")
      }
    }
    for (const host of [url.host, `localhost:${url.port}`, `[::1]:${url.port}`, new URL(desk).host]) {
      expect((yield* request(settings.static.documentPath, { headers: { host } })).status, host).toBe(200)
    }
    for (const path of [settings.static.rootPath, settings.static.documentPath, eventsRoutes.stream, mediaRoutes.read.replace(":key", "key"), bundlePath("a", 1, "index.html"), frameBindingPath]) {
      yield* refused(yield* request(path, { headers: {
        host: "desk.tail.ts.net.other:8443", forwarded: `host="${url.host}"`, "x-forwarded-host": url.host,
        "x-forwarded-proto": "https", "x-forwarded-port": "8443",
      } }), "UntrustedHost")
    }
    for (const host of [html, "desk.tail.ts.net", `desk.tail.ts.net:${url.port}`, "localhost:0", "localhost:bad"]) {
      yield* refused(yield* request(settings.static.rootPath, { headers: { host } }), "UntrustedHost")
    }

    const next = yield* openFrames(request)
    expect(yield* next).toMatchObject({ kind: "snapshot", state: { submissions: [] } })
    const body = JSON.stringify(yield* Effect.promise(cartSubmission))
    const post = (origin: string, host = url.host, path = submissionPath, method = "POST") =>
      request(path, { method, headers: { "content-type": "application/json", host, origin }, body })
    for (const origin of ["null", "invalid", desk, `${url.origin}/`, `${url.origin}, ${url.origin}`,
      `http://localhost:${url.port}`, `chrome-extension://${"q".repeat(32)}`]) {
      yield* refused(yield* post(origin), "UntrustedOrigin")
    }
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      yield* refused(yield* post("https://foreign.example", url.host, "/api/sessions", method), "UntrustedOrigin")
      yield* refused(yield* post(extension, url.host, "/api/sessions", method), "UntrustedOrigin")
    }
    yield* refused(yield* post(extension, url.host, submissionsRoutes.submit), "UntrustedOrigin")
    yield* refused(yield* post(extension, url.host, submissionPath, "PUT"), "UntrustedOrigin")
    yield* refused(yield* post(url.origin, new URL(desk).host), "UntrustedOrigin")
    yield* refused(yield* post(desk, html), "UntrustedHost")
    yield* refused(yield* post(extension, "foreign.example"), "UntrustedHost")
    expect(yield* Effect.promise(() => rows(folder, "SELECT id FROM submission"))).toStrictEqual([])
    for (const [origin, host] of [[extension, url.host], [desk, new URL(desk).host], [url.origin, url.host]] as const) {
      const accepted = yield* post(origin, host)
      expect(accepted.status).toBe(200)
      expect(yield* next).toStrictEqual({ kind: "submission", submission: yield* json(accepted) })
    }
    expect(yield* Effect.promise(() => rows(folder, "SELECT id FROM submission"))).toHaveLength(3)
    const announced = yield* request("/api/sessions", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "mcp" }),
    })
    expect(announced.status).toBe(200)
    expect(yield* json(yield* request("/api/sessions/mcp"))).toStrictEqual({ id: "mcp" })

    const { reviewId } = yield* uploadBundle(folder, url.origin, { cookie: credentials.deskCookie }).pipe(Effect.provide(BunFileSystem.layer))
    const path = bundlePath(reviewId, 1, "index.html")
    yield* refused(yield* request(path), "UntrustedHost")
    const response = yield* request(path, { headers: { host: html, "sec-fetch-dest": "iframe" } })
    expect(response.status).toBe(200)
    expect(response.headers.get("content-security-policy")).toBe("sandbox allow-scripts allow-same-site-none-cookies")
    const content = yield* Effect.promise(() => response.text())
    expect(content).toContain(`data-desk-address="${encodeURIComponent(desk)}"`)
    const receipt = /data-frame-binding="([^"]+)"/.exec(content)?.[1]
    if (!receipt) throw new Error("Missing frame receipt")
    const bind = (origin?: string, body = decodeURIComponent(receipt)) =>
      request(frameBindingPath, { method: "POST", headers: { host: html, ...(origin && { origin }) }, body })
    for (const origin of [undefined, "null", url.origin, extension, "https://foreign.example"]) {
      yield* refused(yield* bind(origin), "UntrustedOrigin")
    }
    expect((yield* bind(desk, "{}")).status).toBe(400)
    const verified = yield* bind(desk)
    expect(verified.status).toBe(204)
    expect(verified.headers.get("access-control-allow-origin")).toBe(desk)
  })))

it.live("allows the registered extension origins to exchange OAuth codes on a shared listener", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { url } = yield* openProcess(folder, undefined, flags)
    yield* checkTokenTrust(url, desk, html)
  })))
