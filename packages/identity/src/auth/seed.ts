import { Effect, Redacted } from "effect"
import { Prompt } from "effect/cli"
import type { Identity } from "./identity.ts"

export const seedAdministrator = Effect.fnUntraced(function* (auth: Identity, email: string) {
  const password = yield* Prompt.run(Prompt.Hidden({ message: "Jelszó" }))
  yield* Effect.tryPromise({
    try: () => auth.api.createUser({ body: { email, name: email, password: Redacted.value(password), role: "admin" } }),
    catch: () => new Error("Az adminisztrátor nem hozható létre. Ellenőrizd a címet és a jelszót. A cím már foglalt lehet."),
  })
})
