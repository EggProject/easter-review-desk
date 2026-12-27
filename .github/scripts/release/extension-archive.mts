import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"

// The same path stands in the assets of .releaserc.json.
export const extensionArchive = "apps/extension/.output/review-desk-chrome-extension.zip"

// The build gets no token of the release.
export function buildExtensionArchive(checkout: string, version: string): string {
  execFileSync("bun", ["run", "zip:extension"], {
    cwd: checkout, stdio: "inherit",
    env: { PATH: process.env["PATH"], HOME: process.env["HOME"], REVIEW_DESK_EXTENSION_VERSION: version },
  })
  const archive = join(checkout, extensionArchive)
  // The GitHub plugin of semantic-release only logs a missing asset and publishes without it.
  if (!existsSync(archive)) throw new Error(`Missing ${extensionArchive}`)
  return archive
}

// semantic-release calls this before it pushes the tag, so a failed build leaves no tag behind.
export function prepare(_options: unknown, context: { cwd: string, nextRelease: { version: string } }): void {
  buildExtensionArchive(context.cwd, context.nextRelease.version)
}
