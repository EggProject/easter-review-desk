import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import {
  appendFileSync, constants, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync,
  renameSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { dirname, isAbsolute, join, relative as relativePath, resolve, sep } from "node:path"
import { stripVTControlCharacters } from "node:util"

export interface StepResult {
  readonly step: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly exitCode: number | null
  readonly signal: NodeJS.Signals | null
}

export class CheckFailed extends Error {}

// Bun and release tools spawn descendants. Interrupt only this command's private POSIX group.
export function startCommand(command: string, args: readonly string[], cwd: string,
  env: NodeJS.ProcessEnv, signal?: AbortSignal) {
  const group = signal !== undefined && process.platform !== "win32"
  const child = spawn(command, args, {
    cwd, env, detached: group, signal: group ? undefined : signal, stdio: ["ignore", "pipe", "pipe"],
  })
  if (group) {
    const cancel = () => {
      if (!child.pid) return
      try {
        process.kill(-child.pid, "SIGTERM")
      } catch (cause) {
        if (!(cause instanceof Error && "code" in cause && cause.code === "ESRCH")) {
          child.emit("error", new Error(`Could not interrupt job group ${String(child.pid)}`, { cause }))
        }
      }
    }
    signal.addEventListener("abort", cancel, { once: true })
    child.once("close", () => { signal.removeEventListener("abort", cancel) })
  }
  return child
}

export class Execution {
  readonly results: StepResult[] = []
  readonly omissions: Record<string, string> = {}
  private readonly scheduled = new Set<string>()
  private readonly secrets = Object.entries(process.env)
    .filter(([name, value]) => /token|password|secret|credential|api_key/i.test(name) && value)
    .map(([, value]) => value ?? "")
    .sort((left, right) => right.length - left.length)

  readonly folder: string
  readonly signal: AbortSignal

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
    options: { readonly job?: Job; readonly env?: Readonly<Record<string, string>>;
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
      const child = startCommand(command, args, cwd,
        options.job?.environment(options.env) ?? { ...process.env, CI: "true" },
        options.cleanup ? undefined : this.signal)
      let stdout = ""
      let stderr = ""
      let error: Error | undefined
      child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk })
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk })
      child.on("error", (cause) => { error = cause })
      child.on("close", (exitCode, signal) => resolve({ stdout, stderr, exitCode, signal, error }))
    })
    this.results.push({ step, cwd, args: argv, exitCode: result.exitCode, signal: result.signal })
    this.log(`${result.stdout}${result.stderr}\n${step}: exit ${result.exitCode ?? result.signal ?? "unavailable"}\n`)
    if (result.error || result.exitCode === null || (options.job && [126, 127, 130, 143].includes(result.exitCode))) {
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

export class VerificationFailed extends Error {}

export class Job {
  readonly name: string
  readonly checkout: string
  readonly state: string
  readonly docker: string

  constructor(name: string, checkout: string, state: string) {
    this.name = name
    this.checkout = checkout
    this.state = state
    this.docker = join(state, "docker")
    for (const directory of ["home", "home/.config", "gh", "docker", "tmp"]) {
      mkdirSync(join(state, directory), { recursive: true, mode: 0o700 })
    }
    // An explicit anonymous entry prevents Docker from auto-selecting a native credential store.
    writeFileSync(join(this.docker, "config.json"), '{"auths":{"https://index.docker.io/v1/":{}}}\n', { mode: 0o600 })
  }

  environment(extra: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
    return {
      ...extra,
      PATH: process.env.PATH, CI: "true",
      HOME: join(this.state, "home"), XDG_CONFIG_HOME: join(this.state, "home/.config"),
      GH_CONFIG_DIR: join(this.state, "gh"), TMPDIR: join(this.state, "tmp"),
      DOCKER_CONFIG: this.docker,
      BUN_INSTALL_CACHE_DIR: join(this.state, "bun"), TURBO_CACHE_DIR: join(this.state, "turbo"),
      npm_config_cache: join(this.state, "npm"), GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
    }
  }
}

export class Worker {
  readonly folder: string
  private readonly jobs = new Map<string, Job>()
  private endpoint: Promise<Record<string, string>> | undefined

  constructor(folder: string) {
    this.folder = folder
    mkdirSync(folder, { recursive: true, mode: 0o700 })
  }

  job(name: string): Job {
    if (!/^[a-z0-9][a-z0-9-]*$/u.test(name) || this.jobs.has(name)) throw new Error(`invalid or repeated job: ${name}`)
    const job = new Job(name, join(this.folder, name), join(this.folder, ".jobs", name))
    this.jobs.set(name, job)
    return job
  }

  async requireDocker(execution: Execution, job: Job): Promise<Record<string, string>> {
    const buildx = join(homedir(), ".docker/cli-plugins/docker-buildx")
    if (existsSync(buildx) && !existsSync(join(job.docker, "cli-plugins"))) {
      mkdirSync(join(job.docker, "cli-plugins"), { mode: 0o700 })
      symlinkSync(buildx, join(job.docker, "cli-plugins/docker-buildx"))
    }
    this.endpoint ??= (async () => {
      const desktopSocket = join(homedir(), ".docker/run/docker.sock")
      const env: Record<string, string> = {}
      if (process.platform === "darwin" && existsSync(desktopSocket)) env.DOCKER_HOST = `unix://${desktopSocket}`
      const platform = await execution.run("inspect validation Docker", this.folder,
        ["docker", "info", "--format", "{{.OSType}}"], { job, env })
      if (platform.trim() !== "linux") throw new Error("required Docker checks need a Linux Docker engine")
      return env
    })()
    return this.endpoint
  }
}

export type ArtifactKind = "checkout" | "install" | "image" | "build"

export interface ArtifactCounts {
  produced: number
  materialized: number
  rejected: number
  bypassed: number
}

interface Entry<T> {
  readonly promise: Promise<T>
  readonly parents: readonly string[]
}

export interface Claim<T> {
  readonly key: string
  readonly resolve: (value: T) => void
  readonly reject: (error: unknown) => void
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : 1)
      .map(([name, item]) => [name, canonical(item)]))
  }
  return value
}

export function digest(value: unknown): string {
  return createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(canonical(value))).digest("hex")
}

// Run-scoped: entries live only as long as one controller run, so nothing outlives the inputs it was verified against.
export class Registry<Values extends Record<ArtifactKind, unknown> = Record<ArtifactKind, string>> {
  readonly counts: Record<ArtifactKind, ArtifactCounts> = {
    checkout: { produced: 0, materialized: 0, rejected: 0, bypassed: 0 },
    install: { produced: 0, materialized: 0, rejected: 0, bypassed: 0 },
    image: { produced: 0, materialized: 0, rejected: 0, bypassed: 0 },
    build: { produced: 0, materialized: 0, rejected: 0, bypassed: 0 },
  }
  private readonly entries: { [K in ArtifactKind]: Map<string, Entry<Values[K]>> } = {
    checkout: new Map(), install: new Map(), image: new Map(), build: new Map(),
  }

  key(kind: ArtifactKind, identity: unknown): string {
    return `${kind}-${digest({ kind, identity })}`
  }

  has(kind: ArtifactKind, identity: unknown): boolean {
    return this.entries[kind].has(this.key(kind, identity))
  }

  claim<K extends ArtifactKind>(kind: K, identity: unknown, parents: readonly string[] = []): Claim<Values[K]> {
    type T = Values[K]
    const key = this.key(kind, identity)
    if (this.entries[kind].has(key)) throw new Error(`artifact ${key} already has a producer`)
    let settle: Pick<Claim<T>, "resolve" | "reject"> | undefined
    const promise = new Promise<T>((resolve, reject) => { settle = { resolve, reject } })
    promise.catch(() => undefined)
    const entry = { promise, parents }
    this.entries[kind].set(key, entry)
    return {
      key,
      resolve: (value) => {
        this.counts[kind].produced++
        settle?.resolve(value)
      },
      reject: (error) => {
        if (this.entries[kind].get(key) === entry) this.entries[kind].delete(key)
        settle?.reject(error)
      },
    }
  }

  async get<K extends ArtifactKind>(kind: K, identity: unknown): Promise<Values[K]> {
    const entry = this.entries[kind].get(this.key(kind, identity))
    if (entry === undefined) throw new Error(`no ${kind} artifact for the requested identity`)
    return await entry.promise
  }

  reject(kind: ArtifactKind, key: string): void {
    this.counts[kind].rejected++
    const doomed = [key]
    for (let index = 0; index < doomed.length; index++) {
      const current = doomed[index]
      for (const entries of Object.values(this.entries)) {
        entries.delete(current ?? "")
        for (const [other, { parents }] of entries) {
          if (current !== undefined && parents.includes(current) && !doomed.includes(other)) doomed.push(other)
        }
      }
    }
  }

  materialized(kind: ArtifactKind): void {
    this.counts[kind].materialized++
  }

  // identity undefined means the complete input identity is unknown, so the artifact is produced without reuse.
  async use<K extends ArtifactKind, R>(
    kind: K, identity: unknown, produce: (key: string) => Promise<Values[K]>,
    consume: (value: Values[K], fresh: boolean) => Promise<R>, parents: readonly string[] = [],
  ): Promise<R> {
    if (identity === undefined) {
      this.counts[kind].bypassed++
      return await consume(await produce(`${kind}-unshared-${this.counts[kind].bypassed}`), true)
    }
    const key = this.key(kind, identity)
    for (;;) {
      const existing = this.entries[kind].get(key)
      let fresh = false
      if (existing === undefined) {
        const claim = this.claim(kind, identity, parents)
        fresh = true
        try {
          claim.resolve(await produce(key))
        } catch (error) {
          claim.reject(error)
          throw error
        }
      }
      const entry = this.entries[kind].get(key)
      if (!entry) continue
      const value = await entry.promise
      try {
        return await consume(value, fresh)
      } catch (error) {
        if (fresh || !(error instanceof VerificationFailed)) throw error
        if (this.entries[kind].get(key) === entry) this.reject(kind, key)
      }
    }
  }
}

export interface Manifest {
  readonly digest: string
  readonly entries: number
}

// Records each path with its type, permissions, size or content digest and link target, and rejects links that leave the boundary.
export function treeManifest(root: string, paths: readonly string[], contents: boolean, boundary = root): Manifest {
  const lines: string[] = []
  function visit(relative: string): void {
    const absolute = join(root, relative)
    const stat = lstatSync(absolute, { throwIfNoEntry: false })
    if (stat === undefined) {
      lines.push(`${relative}\tabsent`)
      return
    }
    const mode = (stat.mode & 0o7777).toString(8)
    if (stat.isSymbolicLink()) {
      const target = readlinkSync(absolute)
      const inside = relativePath(boundary, resolve(dirname(absolute), target))
      if (isAbsolute(target) || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
        throw new VerificationFailed(`unsafe link ${relative} -> ${target}`)
      }
      lines.push(`${relative}\tlink\t${target}`)
    } else if (stat.isDirectory()) {
      lines.push(`${relative}\tdir\t${mode}`)
      for (const name of readdirSync(absolute).sort()) visit(join(relative, name))
    } else if (stat.isFile()) {
      lines.push(`${relative}\tfile\t${mode}\t${contents ? createHash("sha256").update(readFileSync(absolute)).digest("hex") : stat.size}`)
    } else {
      throw new VerificationFailed(`unsupported file type at ${relative}`)
    }
  }
  for (const path of [...paths].sort()) visit(path)
  return { digest: digest(lines.join("\n")), entries: lines.length }
}

export function materialize(source: string, destination: string): void {
  rmSync(destination, { recursive: true, force: true })
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 })
  cpSync(source, destination, { recursive: true, mode: constants.COPYFILE_FICLONE, verbatimSymlinks: true, errorOnExist: true, force: false })
}

// Starts at most `limit` items, starts the next queued item when one settles, and never starts an item after cancellation.
export async function bounded<T>(items: readonly T[], limit: number, signal: AbortSignal,
  work: (item: T) => Promise<void>): Promise<unknown[]> {
  const failures: unknown[] = []
  const queue = items.values()
  let next = 0
  async function lane(): Promise<void> {
    while (next < items.length && !signal.aborted) {
      const item = queue.next()
      if (item.done) return
      next++
      try {
        await work(item.value)
      } catch (error) {
        failures.push(error)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane))
  if (signal.aborted && next < items.length) failures.push(signal.reason)
  return failures
}

export function saveReport(execution: Execution, report: object): void {
  const draft = join(execution.folder, "report.json.tmp")
  writeFileSync(draft, JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flush: true })
  renameSync(draft, join(execution.folder, "report.json"))
}
