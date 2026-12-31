import { config as shared } from "../../../config.ts"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { installation } from "../settings.ts"

export interface InstallConfig {
  readonly chrome: string
  readonly cuaDriver: string
  readonly build: string
  readonly fixtures: string
  // Screenshots are saved only when a folder is named, so a plain run leaves no files behind.
  readonly evidence: string | undefined
}

const testKit = resolve(import.meta.dirname, "../../../../../test-kit")
const product = resolve(testKit, "../../apps/extension")

export function resolveConfig(env: NodeJS.ProcessEnv): InstallConfig {
  return {
    chrome: env.REVIEW_DESK_CHROME_FOR_TESTING ?? join(homedir(), installation.paths.chrome),
    cuaDriver: env.REVIEW_DESK_CUA_DRIVER ?? join(homedir(), installation.paths.cuaDriver),
    build: env.REVIEW_DESK_EXTENSION_BUILD ?? join(product, shared.extensionBuild),
    fixtures: join(testKit, installation.paths.fixtures),
    evidence: env.REVIEW_DESK_INSTALL_EVIDENCE,
  }
}
