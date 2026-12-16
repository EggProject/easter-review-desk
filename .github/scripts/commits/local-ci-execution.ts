import { spawn } from "node:child_process"
import { appendFileSync, renameSync, writeFileSync } from "node:fs"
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

  constructor(readonly folder: string, private readonly signal: AbortSignal) {}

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
      readonly cleanup?: boolean; readonly input?: string | Buffer; readonly binary?: boolean; readonly validation?: boolean } = {},
  ): Promise<string> {
    if (!options.cleanup) this.signal.throwIfAborted()
    if (this.scheduled.has(step)) throw new Error(`duplicate required step: ${step}`)
    this.scheduled.add(step)
    const [command, ...args] = options.worker?.command(cwd, argv, options.env) ?? argv
    this.log(`${step}: ${JSON.stringify(argv)} (cwd ${cwd})\n`)
    const result = await new Promise<{
      stdout: string; stderr: string; exitCode: number | null; signal: NodeJS.Signals | null; error?: Error
    }>((resolve) => {
      const child = spawn(command, args, {
        cwd: options.worker ? "/" : cwd, env: options.worker ? { PATH: process.env.PATH } : { ...process.env, CI: "true" },
        stdio: [options.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
        signal: options.cleanup ? undefined : this.signal,
      })
      let stdout = ""
      let stderr = ""
      let error: Error | undefined
      child.stdout?.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk })
      child.stderr?.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk })
      child.stdin?.on("error", (cause) => { error = cause })
      child.stdin?.end(options.input)
      child.on("error", (cause) => { error = cause })
      child.on("close", (exitCode, signal) => resolve({ stdout, stderr, exitCode, signal, error }))
    })
    this.results.push({ step, cwd, args: argv, exitCode: result.exitCode, signal: result.signal })
    this.log(`${options.binary ? "" : result.stdout}${result.stderr}\n${step}: exit ${result.exitCode ?? result.signal ?? "unavailable"}\n`)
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
  constructor(readonly account: string, readonly folder: string, readonly dockerHost: string) {}

  command(cwd: string, argv: readonly [string, ...string[]], extra: Readonly<Record<string, string>> = {}):
    readonly [string, ...string[]] {
    return ["sudo", "-n", "-u", this.account, "--", "/usr/bin/env", "-i", "-C", cwd,
      "PATH=/usr/local/bin:/usr/bin:/bin", "CI=true",
      `HOME=${this.folder}/home`, `XDG_CONFIG_HOME=${this.folder}/home/.config`,
      `DOCKER_CONFIG=${this.folder}/docker`, `DOCKER_HOST=${this.dockerHost}`,
      `BUN_INSTALL_CACHE_DIR=${this.folder}/bun`, `TURBO_CACHE_DIR=${this.folder}/turbo`,
      `npm_config_cache=${this.folder}/npm`, "GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL=/dev/null",
      ...Object.entries(extra).map(([name, value]) => `${name}=${value}`),
      ...argv]
  }

  async prepare(execution: Execution): Promise<void> {
    await execution.run("create worker directories", this.folder, ["mkdir", "-p", "home", "docker"], { worker: this })
    await execution.run("initialize Docker config", this.folder, ["tee", "docker/config.json"], {
      worker: this, input: "{}\n",
    })
    const info = await execution.run("inspect worker Docker", this.folder,
      ["docker", "info", "--format", "{{json .SecurityOptions}} {{.ServerVersion}}"], { worker: this })
    const separator = info.lastIndexOf(" ")
    const options: unknown = JSON.parse(info.slice(0, separator))
    if (!Array.isArray(options) || !options.includes("name=rootless") || !info.slice(separator + 1).trim()) {
      throw new Error("local CI requires a rootless Docker daemon owned by the worker account")
    }
  }
}

export function saveReport(execution: Execution, report: object): void {
  const draft = join(execution.folder, "report.json.tmp")
  writeFileSync(draft, JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flush: true })
  renameSync(draft, join(execution.folder, "report.json"))
}
