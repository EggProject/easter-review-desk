import { testDatabase } from "../runtime/postgres.ts"
import { Effect } from "effect"
import { randomUUID } from "node:crypto"
import { frameBindingPath, htmlPrefix } from "@easter-review-desk/frame-messages/frame-messages"
import { openIdentity } from "@easter-review-desk/identity/identity"
import { htmlSession } from "@easter-review-desk/identity/html"
import { isExtensionOrigin, config as settings } from "../../src/settings.ts"

function cookie(response: Response) {
  const value = response.headers.get("set-cookie")?.split(";")[0]
  if (!value) throw new Error(`Missing session cookie (${String(response.status)})`)
  return value
}

export const signInDesk = Effect.fnUntraced(function* (dataFolder: string, desk: URL) {
  const { auth, secret } = yield* openIdentity({
    dataFolder, database: testDatabase(dataFolder),
  }, desk, settings)
  const email = randomUUID() + "@example.invalid"
  const password = randomUUID()
  const body = { email, password }
  const { user } = yield* Effect.promise(() => auth.api.createUser({ body: { ...body, name: "Reader" } }))
  const signed = yield* Effect.promise(() => auth.api.signInEmail({ body, asResponse: true }))
  const deskCookie = cookie(signed)
  const session = yield* Effect.promise(() => auth.api.getSession({ headers: new Headers({ cookie: deskCookie }) }))
  if (!session) throw new Error("Missing session")
  const token = async () => (await auth.api.signJWT({ body: { payload: {
    iss: desk.origin + "/api/auth", aud: desk.origin + "/mcp", sub: user.id, azp: randomUUID(), scope: settings.mcp.scope,
  } } })).token
  return { auth, secret, user, session, deskCookie, token }
})

export const client = Effect.fnUntraced(function* (dataFolder: string, url: URL, args: readonly string[]) {
  const origin = (name: string) => args.find(arg => arg.startsWith(name + "="))?.slice(name.length + 1) ?? url.origin
  const desk = new URL(origin("--desk-origin"))
  const html = origin("--html-origin")
  const { auth, secret, user, session, deskCookie, token } = yield* signInDesk(dataFolder, desk)
  const tickets = htmlSession(auth, secret, html)
  const ticket = yield* Effect.promise(() => tickets.issue(session.session))
  const redeemed = yield* Effect.promise(() => tickets.redeem(new Request(html, {
    method: "POST", headers: { origin: desk.origin }, body: ticket,
  }), desk.origin))
  const htmlCookie = cookie(redeemed)
  const key = yield* Effect.promise(() => auth.api.createApiKey({ body: { name: "Browser", userId: user.id } }))
  function headers(path: string, init?: RequestInit) {
    const values = new Headers(init?.headers)
    if (isExtensionOrigin(values.get("origin") ?? "")) values.set("x-api-key", key.key)
    else values.set("cookie", path.startsWith(htmlPrefix) || path === frameBindingPath ? htmlCookie : deskCookie)
    return values
  }
  return { headers, deskCookie, htmlCookie, token }
})
