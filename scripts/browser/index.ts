import { spawnSync } from "node:child_process"
import { existsSync, statSync } from "node:fs"
import { resolve } from "node:path"

const browserImage =
  "mcr.microsoft.com/playwright:v1.66.0-resolute@sha256:b12142793c89073ba625e38174cb5b5b3229b67ab03748cba8e304acf352029b"

// Use Playwright's bundled ZIP reader to keep the build independent of package repositories.
const dockerfile = `FROM ${browserImage}
ARG TARGETARCH
RUN set -eu; \\
    case "$TARGETARCH" in \\
      amd64) archive=bun-linux-x64.zip; digest=94559b3b528995a49452f9f2404cec74f2efd7d06e0a000a8cd214b02c3666eb ;; \\
      arm64) archive=bun-linux-aarch64.zip; digest=18656a3bf0ea5641f5796ae4213b75255579a70a0fded2f337933785568cdf84 ;; \\
      *) printf 'Unsupported Bun architecture: %s\\n' "$TARGETARCH" >&2; exit 1 ;; \\
    esac; \\
    tmp=$(mktemp -d); \\
    cd "$tmp"; \\
    curl -fsSL -o "$archive" "https://github.com/oven-sh/bun/releases/download/bun-v1.4.5/$archive"; \\
    printf '%s  %s\\n' "$digest" "$archive" | sha256sum --check; \\
    perl '-MIO::Uncompress::Unzip=unzip,$UnzipError' \\
      -e 'unzip $ARGV[0] => $ARGV[2], Name => $ARGV[1], Strict => 1 or die "$UnzipError\\n"' \\
      "$archive" "\${archive%.zip}/bun" bun; \\
    install -m 0755 bun /usr/local/bin/bun; \\
    version=$(/usr/local/bin/bun --version); \\
    test "$version" = 1.4.5; \\
    rm -rf "$tmp"
`

const branches = new Set(["shell-navigation", "ordinary-viewers", "batch", "html-extension"])

export function playwrightArgs(feature: string, args: readonly string[]): string[] {
  if (feature !== "prototype-parity") return [`browser/${feature}`, ...args]
  const [branch, ...flags] = args
  const suite = `browser/${feature}/`
  if (branch === undefined || branch.startsWith("-")) return [suite, ...args]
  if (!branches.has(branch) || (flags[0] !== undefined && !flags[0].startsWith("-"))) {
    throw new Error("Expected one prototype-parity branch")
  }
  return [suite + branch + "/", ...flags]
}

if (import.meta.main) runBrowser()

function runBrowser(): void {
  const feature = process.argv[2]
  if (feature === undefined) {
    console.error("usage: bun run browser <feature>")
    process.exitCode = 1
  } else if (!/^[a-z0-9][a-z0-9-]*$/.test(feature)) {
    console.error(`no browser suite folder: packages/test-kit/browser/${feature}`)
    process.exitCode = 1
  } else {
    launch(feature, playwrightArgs(feature, process.argv.slice(3)))
  }
}

function launch(feature: string, filters: readonly string[]): void {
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
        ["build", "-q", "-"],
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
            ...filters,
          ],
          { stdio: "inherit" },
        )
        process.exitCode = result.status ?? 1
      }
    }
  }
}
