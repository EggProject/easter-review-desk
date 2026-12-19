import { homedir } from "node:os"
import { join, resolve } from "node:path"

export interface InstallConfig {
  readonly chrome: string
  readonly cuaDriver: string
  readonly build: string
  readonly fixtures: string
  // Screenshots are saved only when a folder is named, so a plain run leaves no files behind.
  readonly evidence: string | undefined
}

const testKit = resolve(import.meta.dirname, "../../../..")
const product = resolve(testKit, "../../apps/extension")

export function resolveConfig(env: NodeJS.ProcessEnv): InstallConfig {
  return {
    chrome: env.REVIEW_DESK_CHROME_FOR_TESTING ??
      join(
        homedir(),
        "Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
      ),
    cuaDriver: env.REVIEW_DESK_CUA_DRIVER ?? join(homedir(), ".local/bin/cua-driver"),
    build: env.REVIEW_DESK_EXTENSION_BUILD ?? join(product, ".output/chrome-mv3"),
    fixtures: join(testKit, "browser/extension-install/serve.ts"),
    evidence: env.REVIEW_DESK_INSTALL_EVIDENCE,
  }
}
