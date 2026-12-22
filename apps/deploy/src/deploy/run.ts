import { isIPv6 } from "node:net"
import { Effect, Option } from "effect"
import { askMissing } from "../config/ask.ts"
import { accessKeys, type NasKey } from "../config/nas-fields.ts"
import { readSettingsFile } from "../config/read.ts"
import { Dsm } from "../dsm/client.ts"
import { InsecureTlsRefused } from "../dsm/errors.ts"
import { login, logout } from "../dsm/session.ts"
import { capture } from "../process/command.ts"
import { workFolder } from "../package/work.ts"
import { say } from "../terminal/report.ts"
import { checkProject } from "./check.ts"
import { installProject } from "./install.ts"

export interface DeployOptions {
  readonly configFile: Option.Option<string>
  readonly funnel: boolean
  readonly check: boolean
  readonly insecureTls: boolean
}

// The NAS command: the optional settings file, the values that reach the NAS, the sign-in, then --check, the
// install or the update. The work folder of a run lives in the system temp folder.
export const deploy = Effect.fn("deploy")(function* (options: DeployOptions) {
  const given = Option.isSome(options.configFile) ? yield* readSettingsFile(options.configFile.value) : new Map<NasKey, string>()
  // Check build prerequisites before requesting DSM credentials or creating the private work folder.
  if (!options.check) {
    yield* capture("git", ["--version"])
    yield* capture("tar", ["--version"])
    yield* capture("docker", ["buildx", "version"])
    yield* capture("docker", ["info", "--format", "{{.ServerVersion}}"])
  }
  const { values, asked } = yield* askMissing(accessKeys, given)
  const value = (key: NasKey) => values.get(key) ?? ""
  if (value("DSM_CERT_NAME") === "" && !options.insecureTls) return yield* new InsecureTlsRefused()
  if (value("DSM_CERT_NAME") === "") yield* say("Figyelem: --insecure-tls, a DSM tanúsítványát nem ellenőrzöm.")
  const host = isIPv6(value("NAS_HOST")) ? `[${value("NAS_HOST")}]` : value("NAS_HOST")
  const where = `${host}:${value("DSM_PORT")}`
  const tls = value("DSM_CERT_NAME") === "" ? { rejectUnauthorized: false } : { serverName: value("DSM_CERT_NAME") }
  const folder = value("NAS_DIR")
  const dsm = Dsm.layer({ origin: `https://${where}`, tls })
  if (options.check) {
    return yield* Effect.acquireUseRelease(login(where), (account) => checkProject(folder, account, values), () => logout).pipe(Effect.provide(dsm))
  }
  yield* Effect.scoped(Effect.gen(function* () {
    const work = yield* workFolder
    yield* Effect.acquireUseRelease(login(where), (account) => installProject(values, asked, folder, account, work, where, options.funnel), () => logout)
  })).pipe(Effect.provide(dsm))
})
