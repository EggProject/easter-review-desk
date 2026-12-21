import { Effect, Redacted } from "effect"
import { Prompt } from "effect/cli"
import { runServerCommand } from "../runtime/config.ts"
import { runMain } from "../runtime/run-main.ts"
import { requestTrust, ConflictingAuthority } from "../runtime/request-trust.ts"
import { openIdentity } from "./open.ts"

const [email, ...args] = Bun.argv.slice(2)
if (!email || !process.stdin.isTTY) throw new Error("A parancshoz e-mail-cím és interaktív terminál kell.")

// In the image the running server's argument vector selects the volume and database.
const flags = args.length ? args : (await Bun.file("/proc/1/cmdline").text()).split("\0").slice(2).filter(Boolean)
runMain(runServerCommand(flags, (config) => Effect.scoped(Effect.gen(function* () {
  const trust = requestTrust(config, config.port)
  if (trust instanceof ConflictingAuthority) return yield* trust
  const { auth } = yield* openIdentity(config, trust.desk)
  const password = yield* Prompt.run(Prompt.Hidden({ message: "Jelszó" }))
  yield* Effect.tryPromise({
    try: () => auth.api.createUser({ body: { email, name: email, password: Redacted.value(password), role: "admin" } }),
    catch: () => new Error("Az adminisztrátor nem hozható létre. Ellenőrizd a címet és a jelszót. A cím már foglalt lehet."),
  })
  console.log("Az adminisztrátor létrejött.")
}))))
