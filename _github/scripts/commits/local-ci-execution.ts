import { spawn } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, renameSync, symlinkSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { stripVTControlCharacters } from "node:util"

export interface StepResult {
  readonly step: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly exitCode: number | null
  readonly signal: NodeJS.Signals | null
}

export class CheckFailed extends Error {}

export class Execution {
  readonly results: StepResult[] = []
  readonly omissions: Record<string, string> = {}
  private readonly scheduled = new Set<string>()
  private readonly secrets = Object.entries(process.env)
    .filter(([name, value]) => /token|password|secret|credential|api_key/i.test(name) && value)
    .map(([, value]) => value ?? "")
    .sort((left, right) => right.length - left.length)

  readonly folder: string
  private readonly signal: AbortSignal

  constructor(folder: string, signal: AbortSignal) {
    this.folder = folder
    this.signal = signal
  }

  sanitize(text: string): string {
    let output = stripVTControlCharacters(text)
      .replace(/[^\P{Cc}\t\r\n]/gu, "")
      .replace(/(https?:\/\/)[^\s/@]+@/gu, "$1[redacted]@")
      .replace(/\b(?:gh[pousr]_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+)\b/gu, "[redacted]")
    for (const secret of this.secrets) output = output.replaceAll(secret, "[redacted]")
    return output
  }

  log(message: string): void {
    appendFileSync(join(this.folder, "run.log"), this.sanitize(message), { mode: 0o600 })
  }

  skip(step: string, reason: string): void {
    this.omissions[step] = reason
    this.log(`${step}: ${reason}\n`)
  }

  async run(
    step: string, cwd: string, argv: readonly [string, ...string[]],
    options: { readonly worker?: Worker; readonly env?: Readonly<Record<string, string>>;
      readonly cleanup?: boolean; readonly validation?: boolean } = {},
  ): Promise<string> {
    if (!options.cleanup) this.signal.throwIfAborted()
    if (this.scheduled.has(step)) throw new Error(`duplicate required step: ${step}`)
    this.scheduled.add(step)
    const [command, ...args] = argv
    this.log(`${step}: ${JSON.stringify(argv)} (cwd ${cwd})\n`)
    const result = await new Promise<{
      stdout: string; stderr: string; exitCode: number | null; signal: NodeJS.Signals | null; error?: Error
    }>((resolve) => {
      const child = spawn(command, args, {
        cwd, env: options.worker?.environment(options.env) ?? { ...process.env, CI: "true" },
        stdio: ["ignore", "pipe", "pipe"],
        signal: options.cleanup ? undefined : this.signal,
      })
      let stdout = ""
      let stderr = ""
      let error: Error | undefined
      child.stdout?.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk })
      child.stderr?.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk })
      child.on("error", (cause) => { error = cause })
      child.on("close", (exitCode, signal) => resolve({ stdout, stderr, exitCode, signal, error }))
    })
    this.results.push({ step, cwd, args: argv, exitCode: result.exitCode, signal: result.signal })
    this.log(`${result.stdout}${result.stderr}\n${step}: exit ${result.exitCode ?? result.signal ?? "unavailable"}\n`)
    if (result.error || result.exitCode === null || (options.worker && [126, 127, 130, 143].includes(result.exitCode))) {
      throw new Error(`${step} could not run: ${result.error?.message ?? result.signal ?? result.stderr.trim()}`)
    }
    if (result.exitCode !== 0) {
      const detail = `${step} exited ${result.exitCode}: ${result.stderr.trim()}`
      throw options.validation ? new CheckFailed(detail) : new Error(detail)
    }
    return result.stdout
  }

  confirm(required: readonly string[]): void {
    this.signal.throwIfAborted()
    const successful = new Set(this.results.filter(({ exitCode }) => exitCode === 0).map(({ step }) => step))
    if ([...required, ...this.scheduled].some((step) => !successful.has(step))) {
      throw new Error("required local CI steps are incomplete")
    }
  }
}

export class Worker {
  private readonly docker: string
  readonly folder: string

  constructor(folder: string) {
    this.folder = folder
    this.docker = join(folder, "docker")
    for (const directory of ["home", "home/.config", "gh", "docker", "tmp"]) {
      mkdirSync(join(folder, directory), { recursive: true, mode: 0o700 })
    }
    // An explicit anonymous entry prevents Docker from auto-selecting a native credential store.
    writeFileSync(join(this.docker, "config.json"), '{"auths":{"https://index.docker.io/v1/":{}}}\n', { mode: 0o600 })
  }

  environment(extra: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
    return {
      ...extra,
      PATH: process.env.PATH, CI: "true",
      HOME: join(this.folder, "home"), XDG_CONFIG_HOME: join(this.folder, "home/.config"),
      GH_CONFIG_DIR: join(this.folder, "gh"), TMPDIR: join(this.folder, "tmp"),
      DOCKER_CONFIG: this.docker,
      BUN_INSTALL_CACHE_DIR: join(this.folder, "bun"), TURBO_CACHE_DIR: join(this.folder, "turbo"),
      npm_config_cache: join(this.folder, "npm"), GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
    }
  }

  async requireDocker(execution: Execution): Promise<Record<string, string>> {
    const desktopSocket = join(homedir(), ".docker/run/docker.sock")
    const env: Record<string, string> = {}
    if (process.platform === "darwin" && existsSync(desktopSocket)) env.DOCKER_HOST = `unix://${desktopSocket}`
    const buildx = join(homedir(), ".docker/cli-plugins/docker-buildx")
    if (existsSync(buildx)) {
      const plugins = join(this.docker, "cli-plugins")
      mkdirSync(plugins, { mode: 0o700 })
      symlinkSync(buildx, join(plugins, "docker-buildx"))
    }
    const platform = await execution.run("inspect validation Docker", this.folder,
      ["docker", "info", "--format", "{{.OSType}}"], { worker: this, env })
    if (platform.trim() !== "linux") throw new Error("required Docker checks need a Linux Docker engine")
    return env
  }
}

export function saveReport(execution: Execution, report: object): void {
  const draft = join(execution.folder, "report.json.tmp")
  writeFileSync(draft, JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flush: true })
  renameSync(draft, join(execution.folder, "report.json"))
}
