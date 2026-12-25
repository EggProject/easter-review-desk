import { randomUUID } from "node:crypto"
import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { htmlSession } from "../../src/auth/html.ts"
import { openIdentity } from "../../src/auth/open.ts"

const desk = "http://localhost:3000"
const origin = "http://127.0.0.1:3001"

const openAuth = (dataFolder: string) =>
  openIdentity({ dataFolder, host: "127.0.0.1", port: 0, database: { driver: "sqlite" } }, new URL(desk))

const signIn = (auth: Effect.Success<ReturnType<typeof openAuth>>["auth"]) => Effect.promise(async () => {
  const body = { email: `${randomUUID()}@example.invalid`, password: randomUUID() }
  await auth.api.createUser({ body: { ...body, name: "Reader" } })
  const signed = await auth.api.signInEmail({ body, asResponse: true })
  const cookie = signed.headers.get("set-cookie")?.split(";")[0] ?? ""
  const found = await auth.api.getSession({ headers: new Headers({ cookie }) })
  if (!found) throw new Error("Missing session")
  return found.session
})

const redeem = (tickets: ReturnType<typeof htmlSession>, ticket: string) => Effect.promise(async () =>
  (await tickets.redeem(new Request(origin, { method: "POST", headers: { origin: desk }, body: ticket }), desk)).status)

const storedValues = (auth: Effect.Success<ReturnType<typeof openAuth>>["auth"]) => Effect.promise(async () =>
  (await auth.$context).adapter.findMany({ model: "verification" }))

it.live("lets exactly one of two simultaneous redemptions pass and stores no value for the ticket", () =>
  Effect.scoped(Effect.gen(function* () {
    const { auth, secret } = yield* openAuth(yield* tempFolder)
    const session = yield* signIn(auth)
    const tickets = htmlSession(auth, secret, origin)
    const before = yield* storedValues(auth)
    const ticket = yield* Effect.promise(() => tickets.issue(session))
    expect(yield* storedValues(auth), "verification rows after issuing").toStrictEqual(before)
    const statuses = yield* Effect.all([redeem(tickets, ticket), redeem(tickets, ticket)], { concurrency: "unbounded" })
    expect(statuses.sort()).toStrictEqual([204, 401])
  })))

it.live("refuses a ticket from before a restart and accepts a new one", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { session, ticket } = yield* Effect.scoped(Effect.gen(function* () {
      const { auth, secret } = yield* openAuth(folder)
      const signed = yield* signIn(auth)
      const issued = htmlSession(auth, secret, origin)
      return { session: signed, ticket: yield* Effect.promise(() => issued.issue(signed)) }
    }))
    const { auth, secret } = yield* openAuth(folder)
    const tickets = htmlSession(auth, secret, origin)
    expect(yield* redeem(tickets, ticket), "ticket from before the restart").toBe(401)
    const next = yield* Effect.promise(() => tickets.issue(session))
    expect(yield* redeem(tickets, next), "ticket after the restart").toBe(204)
  })))

it.live("drops the tickets of ended and expired sessions and keeps those of live ones", () =>
  Effect.scoped(Effect.gen(function* () {
    const { auth, secret } = yield* openAuth(yield* tempFolder)
    const tickets = htmlSession(auth, secret, origin)
    const ended = yield* signIn(auth)
    const expired = { ...(yield* signIn(auth)), expiresAt: new Date(0) }
    const kept = yield* signIn(auth)
    const issue = (session: typeof kept) => Effect.promise(() => tickets.issue(session))
    yield* issue(expired)
    yield* issue(ended)
    const first = yield* issue(kept)
    const context = yield* Effect.promise(() => auth.$context)
    yield* Effect.promise(() => context.internalAdapter.deleteSession(ended.token))
    const read = yield* Effect.acquireRelease(
      Effect.sync(() => vi.spyOn(context.adapter, "findMany")),
      (spy) => Effect.sync(() => { spy.mockRestore() }),
    )
    const second = yield* issue(kept)
    yield* issue(kept)
    const askedSessions = read.mock.calls.map(([query]) => query.where?.[0]?.value)
    expect(askedSessions, "one read for each issue, without the dropped tickets")
      .toStrictEqual([[ended.id, kept.id], [kept.id]])
    expect(yield* redeem(tickets, first)).toBe(204)
    expect(yield* redeem(tickets, second)).toBe(204)
  })))
