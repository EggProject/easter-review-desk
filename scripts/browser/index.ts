import { spawnSync } from "node:child_process"
import { existsSync, statSync } from "node:fs"
import { resolve } from "node:path"

const browserImage =
  "mcr.microsoft.com/playwright:v1.66.0-resolute@sha256:b12142793c89073ba625e38174cb5b5b3229b67ab03748cba8e304acf352029b"
const bunImage =
  "oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18"

// the pinned browser image holds no bun, so the suite image takes the bun binary from the pinned bun image
const dockerfile = `ARG BUN_IMAGE
ARG BROWSER_IMAGE
FROM \${BUN_IMAGE} AS bun
FROM \${BROWSER_IMAGE}
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
`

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
    const install =
      process.platform === "linux"
        ? { status: 0 }
        : spawnSync(
          "bun",
          [
            "install",
            "--frozen-lockfile",
            "--os=linux",
            `--os=${process.platform}`,
            "--cpu=arm64",
            "--cpu=x64",
          ],
          { cwd: repositoryRoot, stdio: "inherit" },
        )
    if ((install.status ?? 1) !== 0) {
      process.exitCode = install.status ?? 1
    } else {
      // the native packages must load inside the container, so the image carries the linux bun next to the browser
      const build = spawnSync(
        "docker",
        [
          "build",
          "-q",
          "--build-arg",
          `BUN_IMAGE=${bunImage}`,
          "--build-arg",
          `BROWSER_IMAGE=${browserImage}`,
          "-",
        ],
        { input: dockerfile, encoding: "utf8" },
      )
      if ((build.status ?? 1) !== 0) {
        console.error(build.stderr)
        console.error(build.stdout)
        process.exitCode = build.status ?? 1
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
            build.stdout.trim(),
            "xvfb-run",
            "-a",
            "-e",
            "/dev/stderr",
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
  }
}
