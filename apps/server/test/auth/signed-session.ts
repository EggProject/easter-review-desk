import { openTestPostgres } from "../runtime/postgres.ts"
import { randomUUID } from "node:crypto"
import { Effect } from "effect"
import { openIdentity } from "../../src/auth/open.ts"

export const desk = "http://localhost:3000"
export const htmlOrigin = "http://127.0.0.1:3001"

export const openAuth = Effect.fnUntraced(function* (dataFolder: string) {
  const database = yield* openTestPostgres(dataFolder)
  return yield* openIdentity({ dataFolder, host: "127.0.0.1", port: 0, database }, new URL(desk))
})

// A new reader's Desk session and the cookie that carries it.
export const signIn = (auth: Effect.Success<ReturnType<typeof openAuth>>["auth"]) => Effect.promise(async () => {
  const body = { email: `${randomUUID()}@example.invalid`, password: randomUUID() }
  await auth.api.createUser({ body: { ...body, name: "Reader" } })
  const signed = await auth.api.signInEmail({ body, asResponse: true })
  const cookie = signed.headers.get("set-cookie")?.split(";")[0] ?? ""
  const found = await auth.api.getSession({ headers: new Headers({ cookie }) })
  if (!found) throw new Error("Missing session")
  return { session: found.session, cookie }
})
