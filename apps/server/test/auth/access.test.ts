import { config, storage, submissionPath } from "../../src/settings.ts"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { lstat, readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { openFrames } from "../events/frames.ts"
import { cartSubmission, cartTargets } from "../submissions/cart.ts"
import { savedRecord, write } from "../submissions/requests.ts"
import { rows } from "../tasks/database.ts"
import { bundlePath } from "@easter-review-desk/frame-messages/frame-messages"
import { BunFileSystem } from "@effect/platform-bun"
import { uploadBundle } from "../html/bundle.ts"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Clock, Deferred, Effect, Fiber, Schema } from "effect"
import { Pool } from "pg"
import { access } from "../../src/runtime/identity.ts"
import { desk, openAuth, signIn } from "./signed-session.ts"
import { openIdentity } from "@easter-review-desk/identity/identity"
import { openDeskProcess, openProcess } from "../runtime/process.ts"
import { testDatabase } from "../runtime/postgres.ts"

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
    const folder = yield* tempFolder
    const { request, url } = yield* openDeskProcess(folder)
    const keys = () => Effect.promise(() => rows(folder, "SELECT id FROM apikey"))
    expect(yield* keys()).toStrictEqual([])
    const manageKey = (action: "create" | "delete", values: object) => request(`/api/auth/api-key/${action}`, {
      method: "POST", headers: { "content-type": "application/json", origin: url.origin }, body: JSON.stringify(values),
    })
    const verifyAccess = (headers: Headers, expectedStream: number, expectedSubmission: number) =>
      Effect.scoped(Effect.gen(function* () {
        const stream = yield* Effect.promise((signal) => fetch(new URL(eventsRoutes.stream, url), { headers, signal }))
        expect(stream.status).toBe(expectedStream)
        if (stream.ok) {
          const read = yield* openFrames(() => Effect.succeed(stream))
          expect(yield* read).toMatchObject({ kind: "snapshot" })
        } else {
          yield* Effect.promise(() => stream.text())
        }
        const submission = yield* Effect.promise((signal) =>
          fetch(new URL(submissionPath, url), { method: "POST", headers, signal }))
        expect(submission.status).toBe(expectedSubmission)
        yield* Effect.promise(() => submission.text())
      }))

    const created = yield* manageKey("create", { name: "Browser" })
    expect(created.ok).toBe(true)
    const browser = Schema.decodeUnknownSync(Schema.Struct({
      key: Schema.NonEmptyString, id: Schema.NonEmptyString,
    }))(yield* Effect.promise(() => created.json()))
    expect(yield* keys()).toStrictEqual([{ id: browser.id }])
    const headers = new Headers({ "x-api-key": browser.key })
    yield* verifyAccess(new Headers(), 401, 401)
    yield* verifyAccess(headers, 200, 415)
    const deleted = yield* manageKey("delete", { keyId: browser.id })
    expect(deleted.ok).toBe(true)
    expect(yield* Effect.promise(() => deleted.json())).toStrictEqual({ success: true })
    yield* verifyAccess(headers, 401, 401)
    expect(yield* keys()).toStrictEqual([])
  })))

it.live("commits an extension submission only when every selected target still belongs to the Desk", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { request } = yield* openProcess(folder)
    const sample = yield* Effect.promise(cartSubmission)
    const submit = (targets: { sessionId?: string; issueKey?: string }) => request(submissionPath, {
      method: "POST",
      headers: { origin: `chrome-extension://${"a".repeat(32)}`, "content-type": "application/json" },
      body: JSON.stringify({ ...sample, ...targets }),
    })
    const original = yield* savedRecord(yield* write(request, "POST", "", { ...sample, ...cartTargets }))
    const next = yield* openFrames(request)
    expect(yield* next).toMatchObject({ kind: "snapshot", state: { submissions: [original] } })
    const directory = join(folder, storage.media)
    const pictures = sample.marks.map(({ picture }, index) => ({
      name: join(original.id, String(index + 1) + storage.pictureExtension),
      bytes: Buffer.from(picture.src.slice(picture.src.indexOf(",") + 1), "base64"),
    }))
    const verifySubmission = Effect.promise(async () => {
      expect(await rows(folder, "SELECT id FROM submission")).toStrictEqual([{ id: original.id }])
      const entries = await readdir(directory, { recursive: true })
      expect(entries.sort()).toStrictEqual([original.id, ...pictures.map(picture => picture.name)].sort())
      expect((await lstat(join(directory, original.id))).isDirectory()).toBe(true)
      for (const { name, bytes } of pictures) {
        const path = join(directory, name)
        expect((await lstat(path)).isFile(), name).toBe(true)
        expect((await readFile(path)).equals(bytes), name).toBe(true)
      }
    })
    yield* verifySubmission
    for (const targets of [
      { sessionId: "private" }, { issueKey: "outside" },
      { ...cartTargets, issueKey: "outside" }, { ...cartTargets, sessionId: "private" },
    ]) {
      const response = yield* submit(targets)
      expect(response.status).toBe(403)
      expect(response.headers.get("cache-control")).toBe("no-store")
      expect(yield* Effect.promise(() => response.text())).toBe("")
      yield* verifySubmission
    }
    const empty = yield* submit({ sessionId: "", issueKey: cartTargets.issueKey })
    expect(empty.status).toBe(400)
    expect(yield* Effect.promise(() => empty.json())).toMatchObject({ reason: "empty-assignment-target" })
    yield* verifySubmission
    for (const targets of [{}, { sessionId: cartTargets.sessionId }, { issueKey: cartTargets.issueKey }, cartTargets]) {
      const saved = yield* savedRecord(yield* submit(targets))
      expect({ sessionId: saved.sessionId, issueKey: saved.issueKey }).toEqual(targets)
      expect(yield* next).toStrictEqual({ kind: "submission", submission: saved })
    }
  })))

it.live("reads shared targets and serves the original text when a review contains JSON escapes", () =>
  Effect.scoped(Effect.gen(function* () {
    const { request } = yield* openProcess(yield* tempFolder)
    const before = { label: "Before", text: "Old\u0000text" }
    const after = { label: "After", text: "New\ud800text" }
    const { reviewId } = yield* upload(request, form({ ...textItem, before, after }), "Escaped review")
    const sample = yield* Effect.promise(cartSubmission)
    const response = yield* request(submissionPath, {
      method: "POST",
      headers: { origin: `chrome-extension://${"a".repeat(32)}`, "content-type": "application/json" },
      body: JSON.stringify({ ...sample, sessionId: textItem.sessionId, issueKey: textItem.issueKey }),
    })
    expect(response.status).toBe(200)
    const saved = yield* savedRecord(response)
    const next = yield* openFrames(request)
    expect(yield* next).toMatchObject({
      kind: "snapshot",
      state: {
        reviews: [{ id: reviewId, before, after }],
        sessions: [{ id: textItem.sessionId }], issues: [{ key: textItem.issueKey }],
        submissions: [saved],
      },
    })
  })))

it.live("delivers the raw body once to Better Auth and preserves cookies and redirects", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { url } = yield* openProcess(folder)
    const callback = "https://client.invalid/callback"
    const resource = new URL("/mcp", url).href
    const scope = config.mcp.scope + " offline_access"
    const account = yield* Effect.scoped(Effect.gen(function* () {
      const { auth } = yield* openIdentity({ dataFolder: folder, database: testDatabase(folder) }, url, config)
      const email = randomUUID() + "@example.invalid"
      const password = randomUUID()
      yield* Effect.promise(() => auth.api.createUser({ body: { email, password, name: "Reader", role: "admin" } }))
      const signed = yield* Effect.promise(() => auth.api.signInEmail({ body: { email, password }, asResponse: true }))
      const cookie = Schema.decodeUnknownSync(Schema.NonEmptyString)(signed.headers.get("set-cookie")?.split(";")[0])
      const client = yield* Effect.promise(() => auth.api.adminCreateOAuthClient({
        headers: new Headers({ cookie }),
        body: {
          redirect_uris: [callback], scope, grant_types: ["authorization_code", "refresh_token"],
          token_endpoint_auth_method: "none", resources: [resource],
        },
      }))
      return { email, password, clientId: client.client_id }
    }))
    const raw = (path: string, init?: RequestInit) => Effect.promise(() => fetch(new URL(path, url), init))
    const encoded = new TextEncoder().encode(JSON.stringify({ email: account.email, password: account.password }))
    const streaming: RequestInit & { duplex?: "half" } = {
      method: "POST",
      headers: { "content-type": "application/json", origin: url.origin },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoded)
          controller.close()
        },
      }),
      duplex: "half",
    }
    const signed = yield* raw("/api/auth/sign-in/email", streaming)
    expect(signed.status).toBe(200)
    const header = signed.headers.get("set-cookie")
    expect(header).toMatch(/HttpOnly/i)
    const cookie = Schema.decodeUnknownSync(Schema.NonEmptyString)(header?.split(";")[0])
    const session = yield* raw("/api/auth/get-session", { headers: { cookie } })
    expect(session.status).toBe(200)
    expect(yield* Effect.promise(() => session.json())).toMatchObject({ user: { email: account.email } })
    const verifier = randomBytes(32).toString("base64url")
    const query = new URLSearchParams({
      client_id: account.clientId, resource, redirect_uri: callback, response_type: "code", scope,
      state: randomUUID(), code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    })
    const authorize = yield* raw("/api/auth/oauth2/authorize?" + query.toString(), {
      headers: { cookie }, redirect: "manual",
    })
    expect(authorize.status).toBe(302)
    const location = Schema.decodeUnknownSync(Schema.NonEmptyString)(authorize.headers.get("location"))
    expect(new URL(location, url).pathname).toBe("/consent")
  })))

it.live("keeps the authentication pool available for sign-out while a preference commit waits", () =>
  Effect.scoped(Effect.gen(function* () {
    const { auth, secret } = yield* openAuth(yield* tempFolder)
    const { cookie } = yield* signIn(auth)
    const pool = (yield* Effect.promise(() => auth.$context)).options.database
    if (!(pool instanceof Pool)) throw new Error("Missing PostgreSQL authentication pool")
    const waiting = yield* Deferred.make<undefined>()
    const release = yield* Deferred.make<undefined>()
    const clock = yield* Clock.Clock
    const route = access(auth, secret, desk, desk, () => { throw new Error("Unexpected dispatch") }, () => clock.currentTimeMillisUnsafe(),
      (write) => Deferred.succeed(waiting, undefined).pipe(Effect.andThen(Deferred.await(release)), Effect.andThen(write)))
    const path = "/api/preferences"
    const patch = yield* Effect.forkChild(route(new Request(desk + path, {
      method: "PATCH", headers: { cookie, origin: desk, "content-type": "application/json" },
      body: JSON.stringify({ mode: "light" }),
    }), path))
    yield* Effect.gen(function* () {
      yield* Deferred.await(waiting)
      expect(pool.totalCount - pool.idleCount, "busy authentication connections").toBe(0)
      yield* Effect.promise(() => auth.api.signOut({ headers: new Headers({ cookie }), body: {} }))
    }).pipe(Effect.ensuring(Deferred.succeed(release, undefined)))
    expect((yield* Fiber.join(patch))?.status).toBe(401)
  })))

it.live("withdraws a preference write before it starts and commits a later write", () =>
  Effect.scoped(Effect.gen(function* () {
    const { auth, secret } = yield* openAuth(yield* tempFolder)
    const { cookie } = yield* signIn(auth)
    const clock = yield* Clock.Clock
    const entered = yield* Deferred.make<undefined>()
    const release = yield* Deferred.make<undefined>()
    const controller = new AbortController()
    let gated = false
    const route = access(auth, secret, desk, desk, () => { throw new Error("Unexpected dispatch") },
      () => clock.currentTimeMillisUnsafe(),
      (write) => {
        if (gated) return write
        gated = true
        return Deferred.succeed(entered, undefined).pipe(
          Effect.andThen(Deferred.await(release)),
          Effect.andThen(write),
        )
      })
    const path = "/api/preferences"
    const patching = yield* Effect.forkChild(route(new Request(desk + path, {
      method: "PATCH", headers: { cookie, origin: desk, "content-type": "application/json" },
      body: JSON.stringify({ mode: "light" }), signal: controller.signal,
    }), path))
    yield* Deferred.await(entered)
    controller.abort()
    yield* Deferred.succeed(release, undefined)
    const withdrawn = yield* Fiber.join(patching)
    if (withdrawn === undefined) throw new Error("Missing withdrawn response")
    expect(withdrawn.status).toBe(500)
    expect(withdrawn.headers.get("cache-control")).toBe("no-store")
    const before = yield* route(new Request(desk + path, { headers: { cookie } }), path)
    if (before === undefined) throw new Error("Missing preferences response")
    expect(yield* Effect.promise(() => before.json())).toStrictEqual({ theme: null, mode: null, language: null })
    const next = yield* route(new Request(desk + path, {
      method: "PATCH", headers: { cookie, origin: desk, "content-type": "application/json" },
      body: JSON.stringify({ mode: "dark" }),
    }), path)
    if (next === undefined) throw new Error("Missing next response")
    expect(next.status).toBe(200)
    expect(yield* Effect.promise(() => next.json())).toStrictEqual({ theme: null, mode: "dark", language: null })
  })))

it.live("withdraws a preference write in the waiting branch and commits a later write", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { auth, secret } = yield* openAuth(folder)
    const { cookie } = yield* signIn(auth)
    const clock = yield* Clock.Clock
    const entered = yield* Deferred.make<undefined>()
    const release = yield* Deferred.make<undefined>()
    const controller = new AbortController()
    let calls = 0
    const route = access(auth, secret, desk, desk, () => { throw new Error("Unexpected dispatch") },
      () => clock.currentTimeMillisUnsafe(),
      (write) => {
        calls += 1
        if (calls !== 2) return write
        return Deferred.succeed(entered, undefined).pipe(
          Effect.andThen(Deferred.await(release)),
          Effect.andThen(write),
        )
      })
    yield* Effect.ensuring(Effect.gen(function* () {
      yield* Effect.promise(async () => {
        await rows(folder, "CREATE SEQUENCE preference_writes")
        await rows(folder, `CREATE FUNCTION refuse_first_write() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF nextval('preference_writes') = 1 THEN
              RAISE EXCEPTION 'Busy account' USING ERRCODE = '55P03';
            END IF;
            RETURN NEW;
          END
        $$`)
        await rows(folder, `CREATE TRIGGER refuse_first_write BEFORE UPDATE OF mode ON "user"
          FOR EACH ROW EXECUTE FUNCTION refuse_first_write()`)
      })
      const path = "/api/preferences"
      const patching = yield* Effect.forkChild(route(new Request(desk + path, {
        method: "PATCH", headers: { cookie, origin: desk, "content-type": "application/json" },
        body: JSON.stringify({ mode: "light" }), signal: controller.signal,
      }), path))
      yield* Deferred.await(entered)
      controller.abort()
      yield* Deferred.succeed(release, undefined)
      const withdrawn = yield* Fiber.join(patching)
      if (withdrawn === undefined) throw new Error("Missing withdrawn response")
      expect(withdrawn.status).toBe(500)
      expect(withdrawn.headers.get("cache-control")).toBe("no-store")
      expect(yield* Effect.promise(() => rows(folder, "SELECT last_value::integer AS attempts FROM preference_writes"))).toStrictEqual([{ attempts: 1 }])
      const before = yield* route(new Request(desk + path, { headers: { cookie } }), path)
      if (before === undefined) throw new Error("Missing preferences response")
      expect(yield* Effect.promise(() => before.json())).toStrictEqual({ theme: null, mode: null, language: null })
      const next = yield* route(new Request(desk + path, {
        method: "PATCH", headers: { cookie, origin: desk, "content-type": "application/json" },
        body: JSON.stringify({ mode: "light" }),
      }), path)
      if (next === undefined) throw new Error("Missing next response")
      expect(next.status).toBe(200)
      expect(yield* Effect.promise(() => next.json())).toStrictEqual({ theme: null, mode: "light", language: null })
    }), Effect.promise(async () => {
      await rows(folder, `DROP TRIGGER IF EXISTS refuse_first_write ON "user"`)
      await rows(folder, "DROP FUNCTION IF EXISTS refuse_first_write()")
      await rows(folder, "DROP SEQUENCE IF EXISTS preference_writes")
    }))
  })))

it.live("keeps a committed preference write when the request aborts afterwards", () =>
  Effect.scoped(Effect.gen(function* () {
    const { auth, secret } = yield* openAuth(yield* tempFolder)
    const { cookie } = yield* signIn(auth)
    const clock = yield* Clock.Clock
    const controller = new AbortController()
    const route = access(auth, secret, desk, desk, () => { throw new Error("Unexpected dispatch") },
      () => clock.currentTimeMillisUnsafe(),
      (write) => write.pipe(Effect.tap(() => Effect.sync(() => { controller.abort() }))))
    const path = "/api/preferences"
    const response = yield* route(new Request(desk + path, {
      method: "PATCH", headers: { cookie, origin: desk, "content-type": "application/json" },
      body: JSON.stringify({ mode: "dark" }), signal: controller.signal,
    }), path)
    expect(controller.signal.aborted).toBe(true)
    if (response === undefined) throw new Error("Missing response")
    expect(response.status).toBe(200)
    expect(yield* Effect.promise(() => response.json())).toStrictEqual({ theme: null, mode: "dark", language: null })
    const stored = yield* route(new Request(desk + path, { headers: { cookie } }), path)
    if (stored === undefined) throw new Error("Missing stored response")
    expect(yield* Effect.promise(() => stored.json())).toStrictEqual({ theme: null, mode: "dark", language: null })
  })))

it.live("keeps a disconnected request open until its preference write has finished", () =>
  Effect.scoped(Effect.gen(function* () {
    const { auth, secret } = yield* openAuth(yield* tempFolder)
    const { cookie } = yield* signIn(auth)
    const clock = yield* Clock.Clock
    const entered = yield* Deferred.make<undefined>()
    const release = yield* Deferred.make<undefined>()
    const finished = yield* Deferred.make<undefined>()
    const order: string[] = []
    const record = (event: string) => Effect.sync(() => { order.push(event) })
    const controller = new AbortController()
    const route = access(auth, secret, desk, desk, () => { throw new Error("Unexpected dispatch") },
      () => clock.currentTimeMillisUnsafe(),
      (write) => Effect.uninterruptible(Effect.gen(function* () {
        yield* Deferred.succeed(entered, undefined)
        yield* Deferred.await(release)
        return yield* write
      }).pipe(Effect.ensuring(record("write finished").pipe(Effect.andThen(Deferred.succeed(finished, undefined)))))))
    const path = "/api/preferences"
    const patch = yield* Effect.forkChild(route(new Request(desk + path, {
      method: "PATCH", headers: { cookie, origin: desk, "content-type": "application/json" },
      body: JSON.stringify({ mode: "light" }), signal: controller.signal,
    }), path).pipe(Effect.ensuring(record("request closed"))))
    yield* Deferred.await(entered)
    controller.abort()
    const stop = yield* Effect.forkChild(Fiber.interrupt(patch), { startImmediately: true })
    yield* Deferred.succeed(release, undefined)
    yield* Fiber.join(stop)
    yield* Deferred.await(finished)
    expect(order).toEqual(["write finished", "request closed"])
    const stored = yield* route(new Request(desk + path, { headers: { cookie } }), path)
    if (stored === undefined) throw new Error("Missing preferences response")
    expect(yield* Effect.promise(() => stored.json())).toStrictEqual({ theme: null, mode: null, language: null })
  })))
