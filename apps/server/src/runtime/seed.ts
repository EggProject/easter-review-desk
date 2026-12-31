import { openIdentity } from "@easter-review-desk/identity/identity"
import { seedAdministrator } from "@easter-review-desk/identity/seed"
import { Effect } from "effect"
import { config as settings } from "../config.ts"
import { runServerCommand } from "./config.ts"
import { runMain } from "./run-main.ts"
import { requestTrust, ConflictingAuthority } from "./request-trust.ts"

const [email, ...args] = Bun.argv.slice(2)
if (!email || !process.stdin.isTTY) throw new Error("A parancshoz e-mail-cím és interaktív terminál kell.")

// In the image the running server's argument vector selects the volume and database.
const flags = args.length ? args : (await Bun.file("/proc/1/cmdline").text()).split("\0").slice(2).filter(Boolean)
runMain(runServerCommand(flags, (config) => Effect.scoped(Effect.gen(function* () {
  const trust = requestTrust(config, config.port)
  if (trust instanceof ConflictingAuthority) return yield* trust
  const { auth } = yield* openIdentity(config, trust.desk, settings)
  yield* seedAdministrator(auth, email)
  console.log("Az adminisztrátor létrejött.")
}))))
