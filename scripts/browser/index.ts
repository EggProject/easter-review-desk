import { once } from "node:events"
import { tmpdir } from "node:os"
import { execFileSync, spawn, spawnSync } from "node:child_process"
import { existsSync, lstatSync, statSync, realpathSync, mkdtempSync, renameSync, rmSync } from "node:fs"
import { join, resolve } from "node:path"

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

const repositoryRoot = resolve(import.meta.dirname, "../..")

function checkSuite(feature: string): void {
  const folder = resolve(repositoryRoot, "packages/test-kit/browser", feature)
  if (!/^[a-z0-9][a-z0-9-]*$/.test(feature) || !existsSync(folder) || !statSync(folder).isDirectory()) {
    throw new Error(`no browser suite folder: packages/test-kit/browser/${feature}`)
  }
}

export function playwrightArgs(feature: string, args: readonly string[]): string[] {
  checkSuite(feature)
  const [branch, ...flags] = args
  const suite = `browser/${feature}/`
  if (branch?.startsWith("browser/")) {
    const seen = new Set([feature])
    for (const path of args) {
      if (path.startsWith("-")) break
      const name = /^browser\/([a-z0-9-]+)\/$/.exec(path)?.[1]
      if (!name || seen.has(name)) throw new Error(`invalid browser group path: ${path}`)
      checkSuite(name)
      seen.add(name)
    }
    return [suite, ...args]
  }
  if (feature !== "prototype-parity") return [suite, ...args]
  if (branch === undefined || branch.startsWith("-")) return [suite, ...args]
  if (!branches.has(branch) || (flags[0] !== undefined && !flags[0].startsWith("-"))) {
    throw new Error("Expected one prototype-parity branch")
  }
  return [suite + branch + "/", ...flags]
}

const platform = process.arch === "arm64" ? "linux/arm64" : "linux/amd64"

function verifiedImage(id: string): string {
  if (!/^sha256:[a-f0-9]{64}$/.test(id)) throw new Error("invalid browser image ID")
  const inspect = spawnSync("docker", ["image", "inspect", "--format", "{{.Id}} {{.Os}}/{{.Architecture}}", id], { encoding: "utf8" })
  if (inspect.status !== 0 || inspect.stdout.trim() !== `${id} ${platform}`) {
    throw new Error("browser image ID mismatch", { cause: inspect.error ?? inspect.stderr })
  }
  return id
}

export function prepareBrowserImage(): string {
  const build = spawnSync("docker", ["build", "--platform", platform, "-q", "-"], { input: dockerfile, encoding: "utf8" })
  if (build.status !== 0) throw new Error("browser image build failed", { cause: build.error ?? build.stderr })
  return verifiedImage(build.stdout.trim())
}

if (import.meta.main) {
  const feature = process.argv[2]
  if (feature === undefined) {
    console.error("usage: bun run browser <feature>")
    process.exitCode = 1
  } else {
    const filters = playwrightArgs(feature, process.argv.slice(3))
    const suites = filters.flatMap((filter) => filter.startsWith("browser/") ? [filter.split("/")[1] ?? ""] : [])
    if (process.env.REVIEW_DESK_VERIFIED_INSTALL !== undefined) {
      if (process.env.REVIEW_DESK_VERIFIED_INSTALL !== platform) throw new Error("Invalid browser installation")
      const { consume } = await import("./prebuild.ts")
      await consume(suites)
      process.exitCode = await run(filters, suites, process.env.REVIEW_DESK_BROWSER_IMAGE_ID)
    } else if (process.env.REVIEW_DESK_STANDALONE === repositoryRoot) {
      const { produce, consume } = await import("./prebuild.ts")
      await produce(suites, null)
      await consume(suites, true)
      process.exitCode = await run(filters, suites, process.env.REVIEW_DESK_BROWSER_IMAGE_ID)
    } else {
      process.exitCode = await standalone(process.argv.slice(2))
    }
  }
}

// The Docker deployment suite runs against an isolated app container that lives as long as the Playwright container.
async function run(filters: readonly string[], suites: readonly string[], imageId?: string): Promise<number> {
  if (!suites.includes("docker-deploy")) return launch(filters, imageId)
  const { startDeployStack } = await import("./deploy-stack.ts")
  const stack = startDeployStack(platform)
  try {
    return launch(filters, imageId, stack.dockerArgs)
  } finally {
    stack.stop()
  }
}

async function standalone(args: string[]) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "review-browser-")))
  try {
    // The index still lists paths removed by an unstaged move.
    const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      { cwd: repositoryRoot, encoding: "utf8" }).split("\0")
      .filter(name => name && lstatSync(join(repositoryRoot, name), { throwIfNoEntry: false }))
    const archive = join(folder, "source.tar")
    execFileSync("tar", ["-cf", archive, "--null", "-T", "-"], { cwd: repositoryRoot, input: files.join("\0") + "\0" })
    execFileSync("tar", ["-xf", archive], { cwd: folder })
    const install = spawnSync("bun", ["install", "--frozen-lockfile", "--os=linux", `--os=${process.platform}`, "--cpu=arm64", "--cpu=x64"],
      { cwd: folder, stdio: "inherit" })
    if (install.status !== 0) return install.status ?? 1
    const child = spawn("bun", ["scripts/browser/index.ts", ...args], {
      cwd: folder, stdio: "inherit", detached: true,
      env: { ...process.env, REVIEW_DESK_STANDALONE: folder },
    })
    const cancel = () => {
      if (child.pid !== undefined) process.kill(-child.pid, "SIGTERM")
    }
    process.once("SIGINT", cancel)
    process.once("SIGTERM", cancel)
    try {
      const result: unknown[] = await once(child, "close")
      const output = mkdtempSync(join(tmpdir(), "review-evidence-"))
      renameSync(join(folder, "docs/evidence"), join(output, "evidence"))
      console.log("Browser evidence", join(output, "evidence"))
      const code = result[0]
      return typeof code === "number" ? code : 1
    } finally {
      process.off("SIGINT", cancel)
      process.off("SIGTERM", cancel)
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

export function launch(filters: readonly string[], imageId?: string, dockerArgs: readonly string[] = []): number {
  if (process.env.REVIEW_DESK_STANDALONE !== repositoryRoot && process.platform !== "linux" && process.env.REVIEW_DESK_VERIFIED_INSTALL !== platform) {
    const install = spawnSync("bun", [
      "install", "--frozen-lockfile", "--os=linux", `--os=${process.platform}`, "--cpu=arm64", "--cpu=x64",
    ], { cwd: repositoryRoot, stdio: "inherit" })
    if (install.status !== 0) return install.status ?? 1
  }
  const image = imageId === undefined ? prepareBrowserImage() : verifiedImage(imageId)
  const report = process.env.PLAYWRIGHT_JSON_OUTPUT_FILE
  // Standalone runs already have a private checkout. The parent retains its evidence.
  const isolated = process.env.REVIEW_DESK_STANDALONE === repositoryRoot
  const result = spawnSync("docker", [
    "run", "--platform", platform, "--rm", "--init", ...dockerArgs, "-v", `${repositoryRoot}:/repo`, "-w", "/repo/packages/test-kit",
    ...(isolated ? [] : ["-v", `${repositoryRoot}/docs/evidence:/evidence-source:ro`, "--tmpfs", "/repo/docs/evidence"]),
    "-e", `REVIEW_DESK_BROWSER_IMAGE=${browserImage}`, "-e", "NPM_CONFIG_UPDATE_NOTIFIER=false",
    ...(report ? ["-e", `PLAYWRIGHT_JSON_OUTPUT_FILE=${report}`] : []),
    image, ...(isolated ? [] : ["sh", "-ec", 'cp -R /evidence-source/. /repo/docs/evidence/ && exec "$@"', "browser"]),
    "xvfb-run", "-a", "-e", "/dev/stderr", "npx", "--no-install", "playwright",
    "test", "-c", "scripts/browser/playwright.config.ts", ...filters,
  ], { stdio: "inherit" })
  return result.status ?? 1
}
