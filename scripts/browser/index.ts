import { once } from "node:events"
import { randomUUID } from "node:crypto"
import { buildImage, removeContainers, removeImage, Resources, temporaryImage } from "./docker-resources.ts"
import { retainEvidence, standaloneResults } from "./retain-evidence.ts"
import { tmpdir } from "node:os"
import { execFileSync, spawn, spawnSync } from "node:child_process"
import { existsSync, lstatSync, statSync, realpathSync, mkdtempSync, rmSync } from "node:fs"
import { join, resolve } from "node:path"
import { keepGoldens } from "./keep-goldens.ts"
import { snapshotRun } from "./update-snapshots.ts"
import { browserReport, reuseVariable } from "./shared-results.ts"

export const browserImage =
  "mcr.microsoft.com/playwright:v1.66.1-resolute@sha256:07fc423d482c7c7f6d901f2f0ed3b1c8d091210f10d413a4ea03d8d3a24ec8d7"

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

const repositoryRoot = resolve(import.meta.dirname, "../..")

function checkSuite(feature: string): void {
  const folder = resolve(repositoryRoot, "packages/test-kit/browser", feature)
  if (!/^[a-z0-9][a-z0-9-]*$/.test(feature) || !existsSync(folder) || !statSync(folder).isDirectory()) {
    throw new Error(`no browser suite folder: packages/test-kit/browser/${feature}`)
  }
}

export function playwrightArgs(feature: string, args: readonly string[]): string[] {
  checkSuite(feature)
  const suite = `browser/${feature}/`
  if (args[0]?.startsWith("browser/")) {
    const seen = new Set([feature])
    for (const path of args) {
      if (path.startsWith("-")) break
      const name = /^browser\/([a-z0-9-]+)\/$/.exec(path)?.[1]
      if (!name || seen.has(name)) throw new Error(`invalid browser group path: ${path}`)
      checkSuite(name)
      seen.add(name)
    }
  }
  return [suite, ...args]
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

// The controller owns the prepared image until the last consumer exits.
export function prepareBrowserImage(reference = process.env.REVIEW_DESK_IMAGE_REFERENCE ?? temporaryImage()): string {
  if (!/^review-desk-test:[a-f0-9-]{36}$/u.test(reference)) throw new Error("invalid temporary image reference")
  const interrupt = () => { process.exitCode = 1 }
  const signals = ["SIGHUP", "SIGINT", "SIGTERM"] as const
  for (const signal of signals) process.on(signal, interrupt)
  try {
    return buildImage(reference, platform, ["-"], dockerfile)
  } finally {
    for (const signal of signals) process.off(signal, interrupt)
  }
}

if (import.meta.main) {
  // A group signal also reaches the Docker CLI. Let its enclosing finally blocks run.
  const interrupted = new AbortController()
  for (const signal of ["SIGHUP", "SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => { interrupted.abort(new Error("Browser run interrupted")) })
  }
  const feature = process.argv[2]
  if (feature === undefined) {
    console.error("usage: bun run browser <feature>")
    process.exitCode = 1
  } else if (process.env[reuseVariable] !== undefined) {
    // Turbo starts this only without a stored result, and it would upload the empty success.
    if (/remote:r?w/u.test(process.env.TURBO_CACHE ?? "")) throw new Error(reuseVariable + " needs a remote cache that is only read")
    console.log(`No shared result of ${feature}, so its own job runs it`)
  } else {
    const filters = playwrightArgs(feature, process.argv.slice(3))
    const snapshots = snapshotRun(filters, process.env)
    const suites = filters.flatMap((filter) => filter.startsWith("browser/") ? [filter.split("/")[1] ?? ""] : [])
    if (process.env.REVIEW_DESK_VERIFIED_INSTALL !== undefined) {
      if (process.env.REVIEW_DESK_VERIFIED_INSTALL !== platform) throw new Error("Invalid browser installation")
      const { consume } = await import("./prebuild.ts")
      await consume(suites)
      interrupted.signal.throwIfAborted()
      // Turbo keeps the report of a single suite. A job that runs several suites names its own report.
      const shared = suites.length === 1 && process.env.PLAYWRIGHT_JSON_OUTPUT_FILE === undefined
      if (shared) process.env.PLAYWRIGHT_JSON_OUTPUT_FILE = "/repo/" + browserReport(feature)
      process.exitCode = await run([...snapshots.args, ...(shared ? ["--reporter=list,json"] : [])], suites, process.env.REVIEW_DESK_BROWSER_IMAGE_ID)
    } else if (process.env.REVIEW_DESK_STANDALONE === repositoryRoot) {
      const { produce, consume } = await import("./prebuild.ts")
      await produce(suites, null)
      await consume(suites, true)
      interrupted.signal.throwIfAborted()
      process.exitCode = await run(snapshots.args, suites, process.env.REVIEW_DESK_BROWSER_IMAGE_ID)
    } else {
      process.exitCode = await standalone(process.argv.slice(2), interrupted.signal, snapshots.updating ? suites : [])
    }
  }
}

// The Docker deployment suite runs against an isolated app container that lives as long as the Playwright container.
async function run(filters: readonly string[], suites: readonly string[], imageId?: string): Promise<number> {
  if (!suites.includes("docker-deploy")) return launch(filters, imageId)
  const { startDeployStack } = await import("./deploy-stack.ts")
  const resources = new Resources()
  const stack = startDeployStack(platform)
  resources.defer(() => { stack.stop() })
  return resources.use(() => launch(filters, imageId, stack.dockerArgs))
}

async function standaloneChild(folder: string, args: string[], signal: AbortSignal) {
  signal.throwIfAborted()
  const child = spawn("bun", args, {
    cwd: folder, stdio: "inherit", detached: true,
    env: { ...process.env, REVIEW_DESK_STANDALONE: folder },
  })
  const cancel = () => {
    if (!child.pid) return
    try {
      process.kill(-child.pid, "SIGTERM")
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) {
        console.error("Could not stop the browser process group", error)
      }
    }
  }
  signal.addEventListener("abort", cancel, { once: true })
  try {
    const result: unknown[] = await once(child, "close")
    return typeof result[0] === "number" ? result[0] : 1
  } finally {
    signal.removeEventListener("abort", cancel)
  }
}

async function standalone(args: string[], signal: AbortSignal, goldenSuites: readonly string[]) {
  signal.throwIfAborted()
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "review-browser-")))
  try {
    // The index still lists paths removed by an unstaged move.
    const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      { cwd: repositoryRoot, encoding: "utf8" }).split("\0")
      .filter(name => name && lstatSync(join(repositoryRoot, name), { throwIfNoEntry: false }))
    const archive = join(folder, "source.tar")
    execFileSync("tar", ["-cf", archive, "--null", "-T", "-"], { cwd: repositoryRoot, input: files.join("\0") + "\0" })
    execFileSync("tar", ["-xf", archive], { cwd: folder })
    rmSync(archive)
    const install = await standaloneChild(folder, ["install", "--frozen-lockfile", "--os=linux",
      `--os=${process.platform}`, "--cpu=arm64", "--cpu=x64"], signal)
    if (install !== 0) return install
    const results = standaloneResults(folder, args)
    const code = await standaloneChild(folder, ["scripts/browser/index.ts", ...results.command], signal)
    if (goldenSuites.length > 0) {
      for (const line of keepGoldens(folder, repositoryRoot, goldenSuites, code)) console.log(line)
    }
    const artifacts = results.retain()
    if (artifacts) console.log("Browser artifacts", artifacts)
    const output = retainEvidence(folder, repositoryRoot)
    if (output) console.log("Browser evidence", output)
    signal.throwIfAborted()
    return code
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
  const resources = new Resources()
  return resources.use(() => {
    const reference = temporaryImage()
    if (imageId === undefined) resources.defer(() => { removeImage(reference) })
    const image = imageId === undefined ? prepareBrowserImage(reference) : verifiedImage(imageId)
    const label = `review-desk-browser=${randomUUID()}`
    resources.defer(() => { removeContainers(label) })
    const report = process.env.PLAYWRIGHT_JSON_OUTPUT_FILE
    // The standalone parent keeps only new and changed evidence.
    const isolated = process.env.REVIEW_DESK_STANDALONE === repositoryRoot
    const result = spawnSync("docker", [
      "run", "--platform", platform, "--rm", "--init", "--sig-proxy=false", "--label", label, ...dockerArgs,
      // Keep Chrome profiles and fixture databases off the disk journal. Video tests execute a temporary Bun stub.
      "--tmpfs", "/tmp:exec", "-v", `${repositoryRoot}:/repo`, "-w", "/repo/packages/test-kit",
      ...(isolated ? [] : ["-v", `${repositoryRoot}/docs/evidence:/evidence-source:ro`, "--tmpfs", "/repo/docs/evidence"]),
      "-e", `REVIEW_DESK_BROWSER_IMAGE=${browserImage}`, "-e", "NPM_CONFIG_UPDATE_NOTIFIER=false",
      ...(report ? ["-e", `PLAYWRIGHT_JSON_OUTPUT_FILE=${report}`] : []),
      image, ...(isolated ? [] : ["sh", "-ec", 'cp -R /evidence-source/. /repo/docs/evidence/ && exec "$@"', "browser"]),
      "xvfb-run", "-a", "-e", "/dev/stderr", "npx", "--no-install", "playwright",
      "test", "-c", "scripts/browser/playwright.config.ts", ...filters,
    ], { stdio: "inherit" })
    return result.status ?? 1
  })
}
