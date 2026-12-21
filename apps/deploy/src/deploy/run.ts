import { isIPv6 } from "node:net"
import { Effect } from "effect"
import { readNasConfig } from "../config/read.ts"
import { Dsm } from "../dsm/client.ts"
import { InsecureTlsRefused } from "../dsm/errors.ts"
import { login, logout } from "../dsm/session.ts"
import { preparePackage } from "../package/assemble.ts"
import { say } from "../terminal/report.ts"
import { checkProject } from "./check.ts"
import { installProject } from "./install.ts"

export interface DeployOptions {
  readonly configFile: string
  readonly check: boolean
  readonly build: boolean
  readonly insecureTls: boolean
}

// The NAS command: settings, package, sign-in, then --check, install or update.
export const deploy = Effect.fn("deploy")(function* (options: DeployOptions) {
  const settings = yield* readNasConfig(options.configFile)
  if (settings.DSM_CERT_NAME === "" && !options.insecureTls) return yield* new InsecureTlsRefused()
  if (settings.DSM_CERT_NAME === "") yield* say("Figyelem: --insecure-tls, a DSM tanúsítványát nem ellenőrzöm.")
  const pkg = options.check ? undefined : yield* preparePackage(settings, options.build)
  const host = isIPv6(settings.NAS_HOST) ? `[${settings.NAS_HOST}]` : settings.NAS_HOST
  const where = `${host}:${settings.DSM_PORT}`
  const tls = settings.DSM_CERT_NAME === "" ? { rejectUnauthorized: false } : { serverName: settings.DSM_CERT_NAME }
  yield* Effect.acquireUseRelease(login(where), (account) =>
    pkg === undefined ? checkProject(settings, account) : installProject(settings, pkg, account), () => logout).pipe(
    Effect.provide(Dsm.layer({ origin: `https://${where}`, tls })),
  )
})
