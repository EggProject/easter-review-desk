import { bundlePath } from "@easter-review-desk/frame-messages/frame-messages"
import { BunFileSystem } from "@effect/platform-bun"
import { uploadBundle } from "../html/bundle.ts"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { submissionPath } from "../../src/runtime/request-trust.ts"
import { openProcess } from "../runtime/process.ts"

it.live("keeps the HTML credential separate and checks the Desk session after logout", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { url, credentials, request } = yield* openProcess(folder)
    const raw = (path: string, init?: RequestInit) => Effect.promise(() => fetch(new URL(path, url), init))
    const { reviewId } = yield* uploadBundle(folder, url.origin, { cookie: credentials.deskCookie }).pipe(Effect.provide(BunFileSystem.layer))
    const entry = bundlePath(reviewId, 1, "index.html")
    expect((yield* raw(eventsRoutes.stream)).status).toBe(401)
    expect((yield* raw(entry)).status).toBe(401)
    expect((yield* raw(entry, { headers: { cookie: credentials.deskCookie } })).status).toBe(401)
    const redeem = (body: string) => raw("/html/.session", { method: "POST", headers: { origin: url.origin }, body })
    const response = yield* request("/api/html-ticket", { method: "POST" })
    const ticket = yield* Effect.promise(() => response.text())
    expect((yield* redeem(ticket + "x")).status).toBe(401)
    const results = yield* Effect.all([redeem(ticket), redeem(ticket)], { concurrency: "unbounded" })
    expect(results.map(result => result.status).sort()).toEqual([204, 401])
    const issued = results.find(result => result.status === 204)?.headers.get("set-cookie")?.split(";")[0]
    if (!issued) throw new Error("Missing HTML session cookie")
    const frame = () => raw(entry, { headers: { cookie: issued, "sec-fetch-dest": "iframe" } })
    expect((yield* frame()).status).toBe(200)
    const pending = yield* request("/api/html-ticket", { method: "POST" })
    const unused = yield* Effect.promise(() => pending.text())
    expect((yield* request(entry, { headers: { "sec-fetch-dest": "iframe" } })).status).toBe(200)
    expect((yield* request("/api/auth/sign-out", { method: "POST", headers: { origin: url.origin } })).ok).toBe(true)
    expect((yield* redeem(ticket)).status).toBe(401)
    expect((yield* redeem(unused)).status).toBe(401)
    expect((yield* frame()).status).toBe(401)
    expect((yield* request(entry)).status).toBe(401)
    expect((yield* request(eventsRoutes.stream)).status).toBe(401)
  })))

it.live("revokes extension access to both submissions and the event stream", () =>
  Effect.scoped(Effect.gen(function* () {
    const { request, url } = yield* openProcess(yield* tempFolder)
    const manage = (action: string, body: object) => request("/api/auth/api-key/" + action, {
      method: "POST", headers: { origin: url.origin, "content-type": "application/json" }, body: JSON.stringify(body),
    })
    const created = yield* manage("create", { name: "Browser" })
    expect(created.ok).toBe(true)
    const value = Schema.decodeUnknownSync(Schema.Struct({ key: Schema.String, id: Schema.String }))(yield* Effect.promise(() => created.json()))
    const access = (key?: string) => Effect.promise(async () => {
      const headers = new Headers()
      if (key) headers.set("x-api-key", key)
      const stream = await fetch(new URL(eventsRoutes.stream, url), { headers })
      await stream.body?.cancel()
      const post = await fetch(new URL(submissionPath, url), { method: "POST", headers })
      return [stream.status, post.status]
    })
    expect(yield* access()).toEqual([401, 401])
    expect(yield* access(value.key)).toEqual([200, 415])
    expect((yield* manage("delete", { keyId: value.id })).ok).toBe(true)
    expect(yield* access(value.key)).toEqual([401, 401])
  })))
