// Compares every package that a lockfile of the repository names with the published vulnerabilities, and installs nothing.
import { posix } from "node:path"
import { ci } from "../config.ts"
import { auditBunLock } from "./bun-audit.ts"
import { auditNpmLock } from "./npm-audit.ts"
import { connectTo } from "./registry.ts"
import { conclude, NOT_CHECKED, type Result } from "./result.ts"
import { openCheckout } from "./tracked-files.ts"

// A path that names no lockfile would leave out nothing, and say nothing.
function refuseUnknown(setting: string, files: readonly string[], lockFiles: readonly string[]): void {
  const unknown = files.filter((file) => !lockFiles.includes(file))
  if (unknown.length > 0) throw new Error(`The setting audit.${setting} names what is no tracked lockfile: ${unknown.join(", ")}`)
}

export async function audit(root: string, settings: Pick<typeof ci.audit, "exceptions" | "excludedLockFiles" | "registry">): Promise<Result> {
  const { exceptions, excludedLockFiles, registry } = settings
  const checkout = await openCheckout(root)
  refuseUnknown("excludedLockFiles", excludedLockFiles, checkout.lockFiles)
  refuseUnknown("exceptions.lockFile", exceptions.advisories.length > 0 ? [exceptions.lockFile] : [], checkout.lockFiles)
  const connection = connectTo(registry)
  const check = async (file: string): Promise<Result> => {
    const name = posix.basename(file)
    if (ci.audit.npmLockFiles.includes(name)) return auditNpmLock(root, file, checkout, connection)
    if (ci.audit.bunLockFiles.includes(name)) {
      return auditBunLock(root, file, checkout, registry, file === exceptions.lockFile ? exceptions.advisories : [])
    }
    throw new Error("This check reads only the lockfiles of npm and the text lockfile of Bun.")
  }
  const results = await Promise.all(checkout.lockFiles.filter((file) => !excludedLockFiles.includes(file)).map(async (file) => {
    try {
      return await check(file)
    } catch (error) {
      // A failure does not hide the results of the other lockfiles.
      return { lines: [`${file}: NOT CHECKED`, String(error)], status: NOT_CHECKED }
    }
  }))
  const { lines, status } = conclude(results.map((result) => result.status))
  const skipped = excludedLockFiles.map((file) => `${file}: SKIPPED, because the setting audit.excludedLockFiles names it`)
  return { lines: [...results.flatMap((result) => result.lines), ...skipped, ...lines], status }
}
