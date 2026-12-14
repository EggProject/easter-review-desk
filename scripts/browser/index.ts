import { spawnSync } from "node:child_process"
import { existsSync, statSync } from "node:fs"
import { resolve } from "node:path"

const browserImage =
  "mcr.microsoft.com/playwright:v1.66.0-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe"

const feature = process.argv[2]
if (feature === undefined) {
  console.error("usage: bun run browser <feature>")
  process.exitCode = 1
} else if (!/^[a-z0-9][a-z0-9-]*$/.test(feature)) {
  console.error(`no browser suite folder: packages/test-kit/browser/${feature}`)
  process.exitCode = 1
} else {
  const repositoryRoot = resolve(import.meta.dirname, "../..")
  const featureFolder = resolve(repositoryRoot, "packages/test-kit/browser", feature)
  if (!existsSync(featureFolder) || !statSync(featureFolder).isDirectory()) {
    console.error(`no browser suite folder: packages/test-kit/browser/${feature}`)
    process.exitCode = 1
  } else {
    const result = spawnSync(
      "docker",
      [
        "run",
        "--rm",
        "--init",
        "-v",
        `${repositoryRoot}:/repo`,
        "-w",
        "/repo/packages/test-kit",
        "-e",
        `REVIEW_DESK_BROWSER_IMAGE=${browserImage}`,
        "-e",
        "NPM_CONFIG_UPDATE_NOTIFIER=false",
        browserImage,
        "xvfb-run",
        "-a",
        "npx",
        "--no-install",
        "playwright",
        "test",
        "-c",
        "playwright.config.ts",
        `browser/${feature}`,
        ...process.argv.slice(3),
      ],
      { stdio: "inherit" },
    )
    process.exitCode = result.status ?? 1
  }
}
