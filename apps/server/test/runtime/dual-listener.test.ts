import { openTestPostgres } from "./postgres.ts"
import { bundlePath, frameBindingPath } from "@easter-review-desk/frame-messages/frame-messages"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { bundle } from "../../src/runtime/settings.ts"
import { config as settings } from "../../src/settings.ts"
import { join } from "node:path"
import { BunFileSystem } from "@effect/platform-bun"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { serve } from "../../src/runtime/serve.ts"
import { uploadBundle } from "../html/bundle.ts"
import { openProcess } from "./process.ts"

const host = "127.0.0.1"
const desk = "https://review.example:8443"
const html = "https://review.example:10000"
const split = [`--desk-origin=${desk}`, `--html-origin=${html}`]
const meta = `<meta name="review-desk-html-origin" content="${html}" />`
const index = new URL(settings.static.index, bundle)

const listener = (port: number) => Effect.acquireRelease(
  Effect.sync(() => Bun.serve({ hostname: host, port, fetch: () => new Response(null, { status: 204 }) })),
  (server) => Effect.promise(() => server.stop(true)),
)

const freePort = Effect.scoped(Effect.map(listener(0), (server) => Number(server.url.port)))

const refused = Effect.fnUntraced(function* (response: Response, reason: "UntrustedOrigin" | "UntrustedHost") {
  expect(response.status).toBe(403)
  expect(yield* Effect.promise(() => response.text())).toBe(JSON.stringify({ _tag: "RequestRefused", reason }))
})

const text = (response: Response) => Effect.promise(() => response.text())

it.live("serves the Desk and the isolated HTML on their own listeners and refuses wrong-side requests", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const htmlPort = yield* freePort
    const { request, url, credentials } = yield* openProcess(folder, undefined, ["--html-port", String(htmlPort), ...split])
    const isolated = (path: string, init?: RequestInit) =>
      Effect.promise(() => fetch(new URL(path, `http://${host}:${String(htmlPort)}`), { ...init, headers: credentials.headers(path, init), redirect: "manual" }))
    const deskHost = new URL(desk).host
    const htmlHost = new URL(html).host

    for (const [send, wrong, valid] of [[request, htmlHost, deskHost], [isolated, deskHost, htmlHost]] as const) {
      for (const authority of [wrong, "unknown.example"]) {
        for (const path of ["/api/auth/get-session", "/mcp", "/api/preferences", frameBindingPath, "/html/a/1/index.html"]) {
          yield* refused(yield* send(path, { headers: {
            host: authority, forwarded: "host=" + valid, "x-forwarded-host": valid, "x-forwarded-proto": "https",
          } }), "UntrustedHost")
        }
      }
    }

    const page = yield* Effect.promise(() => Bun.file(index).text())
    for (const path of [settings.static.rootPath, settings.static.indexPath]) {
      for (const authority of [url.host, deskHost]) {
        const response = yield* request(path, { headers: { host: authority } })
        expect(response.status).toBe(200)
        expect(response.headers.get("content-type")).toMatch(/^text\/html\b/)
        expect(yield* text(response)).toBe(page.replace("</head>", `${meta}</head>`))
      }
    }

    const { reviewId } = yield* uploadBundle(folder, url.origin, { cookie: credentials.deskCookie }).pipe(Effect.provide(BunFileSystem.layer))
    const entry = bundlePath(reviewId, 1, "index.html")
    const htmlAddress = new URL(entry, `http://${host}:${String(htmlPort)}`)
    for (const cookie of ["", credentials.deskCookie]) {
      const denied = yield* Effect.promise(() => fetch(htmlAddress, { headers: { host: htmlHost, cookie } }))
      expect(denied.status).toBe(401)
      expect(yield* text(denied)).toBe("")
    }
    const served = yield* isolated(entry, { headers: { host: htmlHost, "sec-fetch-dest": "iframe" } })
    expect(served.status).toBe(200)
    const content = yield* text(served)
    expect(content).toContain(`data-desk-address="${encodeURIComponent(desk)}"`)

    for (const authority of [deskHost, htmlHost, url.host]) {
      yield* refused(yield* request(entry, { headers: { host: authority } }), "UntrustedHost")
      yield* refused(yield* request(frameBindingPath, { method: "POST", headers: { host: authority, origin: desk }, body: "{}" }), "UntrustedHost")
    }
    for (const path of [settings.static.rootPath, settings.static.indexPath, settings.static.documentPath, eventsRoutes.stream, "/api/sessions/mcp", "/absent"]) {
      for (const authority of [htmlHost, deskHost, `${host}:${String(htmlPort)}`, `localhost:${String(htmlPort)}`]) {
        yield* refused(yield* isolated(path, { headers: { host: authority } }), "UntrustedHost")
      }
    }
    const asset = /(?:src|href)="(\/assets\/[^"]+)"/.exec(page)?.[1]
    if (asset === undefined) throw new Error("Missing asset path in the built index")
    expect((yield* request(asset)).status).toBe(200)
    yield* refused(yield* isolated(asset, { headers: { host: htmlHost } }), "UntrustedHost")
    yield* refused(yield* isolated(entry, { headers: { host: deskHost } }), "UntrustedHost")
    yield* refused(yield* isolated(entry, { headers: { host: `${host}:${String(htmlPort)}` } }), "UntrustedHost")
    yield* refused(yield* isolated(entry, { headers: { host: `review.example:${url.port}` } }), "UntrustedHost")

    const receipt = /data-frame-binding="([^"]+)"/.exec(content)?.[1]
    if (receipt === undefined) throw new Error("Missing frame receipt")
    const bind = (origin?: string) => isolated(frameBindingPath, {
      method: "POST", headers: { host: htmlHost, ...(origin && { origin }) }, body: decodeURIComponent(receipt),
    })
    for (const origin of [undefined, "null", html, url.origin, "https://foreign.example"]) {
      yield* refused(yield* bind(origin), "UntrustedOrigin")
    }
    const verified = yield* bind(desk)
    expect(verified.status).toBe(204)
    expect(verified.headers.get("access-control-allow-origin")).toBe(desk)
  })))

it.live("releases both listeners when the process stops", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const htmlPort = yield* freePort
    const deskPort = yield* Effect.scoped(Effect.gen(function* () {
      const { url } = yield* openProcess(folder, undefined, ["--html-port", String(htmlPort), ...split])
      return Number(url.port)
    }))
    expect(Number((yield* listener(deskPort)).url.port)).toBe(deskPort)
    expect(Number((yield* listener(htmlPort)).url.port)).toBe(htmlPort)
  })))

it.live("fails startup on an occupied HTML port and releases the Desk listener", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const deskPort = yield* freePort
    const log = yield* Effect.acquireRelease(
      Effect.sync(() => vi.spyOn(console, "log")),
      (spy) => Effect.sync(() => { spy.mockRestore() }),
    )
    yield* Effect.scoped(Effect.gen(function* () {
      const occupied = yield* listener(0)
      const htmlPort = Number(occupied.url.port)
      const error = yield* Effect.flip(serve({
        host, port: deskPort, htmlPort, deskOrigin: desk, htmlOrigin: html, dataFolder: join(folder, "data"),
        database: yield* openTestPostgres(folder),
      }))
      expect(error).toMatchObject({ _tag: "ListenerBindingFailed", host, port: htmlPort })
      expect(error).toHaveProperty("cause")
      expect((yield* Effect.promise(() => fetch(occupied.url))).status).toBe(204)
    }))
    expect(log).not.toHaveBeenCalled()
    expect(Number((yield* listener(deskPort)).url.port)).toBe(deskPort)
  })))

it.live("keeps the single shared listener without the HTML port", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { request, url, credentials } = yield* openProcess(folder, undefined, split)
    const page = yield* Effect.promise(() => Bun.file(index).text())
    expect(yield* text(yield* request(settings.static.rootPath))).toBe(page.replace("</head>", `${meta}</head>`))
    const { reviewId } = yield* uploadBundle(folder, url.origin, { cookie: credentials.deskCookie }).pipe(Effect.provide(BunFileSystem.layer))
    const response = yield* request(bundlePath(reviewId, 1, "index.html"), { headers: { host: new URL(html).host } })
    expect(response.status).toBe(200)
    yield* refused(yield* request(settings.static.rootPath, { headers: { host: new URL(html).host } }), "UntrustedHost")
    const plain = yield* openProcess(yield* tempFolder)
    expect(yield* text(yield* plain.request(settings.static.indexPath))).toBe(page.replace("</head>", '<meta name="review-desk-html-origin" content="" /></head>'))
  })))
