import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { containsBuilderNode, inspectBuilder, removeBuilder } from "@easter-review-desk/image-build/image-build"
import { removeTag } from "./builder.ts"

// Only unfinished tests leave records. Recover each resource independently, even after an error.
export function recoverDockerResources(records: string) {
  const errors: unknown[] = []
  function attempt(action: () => void) {
    try {
      action()
    } catch (error) {
      errors.push(error)
    }
  }
  for (const record of readdirSync(records).sort()) {
    const previous = errors.length
    const [, kind, name] = /^(builder|image|stack|tailscale)\.(rd-[a-f0-9-]{36})$/u.exec(record) ?? []
    if (!name) {
      errors.push(new Error(`Invalid test resource: ${record}`))
      continue
    }
    if (kind === "builder") {
      attempt(() => {
        const output = execFileSync("docker", inspectBuilder(name), { encoding: "utf8" })
        if (!containsBuilderNode(output, name)) throw new Error(`Unverified test builder ${name}`)
        execFileSync("docker", removeBuilder(name))
      })
    } else if (kind === "image") {
      attempt(() => { removeTag(`review-desk-app:${name}`, name) })
    } else {
      attempt(() => {
        execFileSync("docker", ["compose", "-p", name, "down", "--volumes", "--remove-orphans"], {
          cwd: records, env: { ...process.env, COMPOSE_FILE: "", COMPOSE_ENV_FILES: "", COMPOSE_DISABLE_ENV_FILE: "1" },
        })
      })
      if (kind === "stack") {
        attempt(() => { removeTag(`${name}-app:local`, name) })
        attempt(() => { removeTag(`${name}-backup:local`, name) })
      }
    }
    if (errors.length === previous) attempt(() => { unlinkSync(join(records, record)) })
  }
  if (errors.length) throw new AggregateError(errors, errors.map(String).join("\n"))
}

// Only ESRCH proves that the private process group has no remaining consumers.
function signalGroup(group: number, signal: 0 | "SIGTERM") {
  if (group <= 1) throw new Error("Invalid Docker test process group")
  try {
    process.kill(-group, signal)
    return true
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return false
    throw error
  }
}

export async function runDockerTests(args: string[]) {
  const root = mkdtempSync(join(tmpdir(), "review-docker-tests-"))
  const records = join(root, "records")
  const scratch = join(root, "scratch")
  const state = { interrupted: false }
  let remove: string | undefined = root
  let code = 1
  try {
    mkdirSync(records)
    mkdirSync(scratch)
    const child = spawn(process.execPath, args, {
      detached: true, stdio: "inherit",
      env: { ...process.env, TMPDIR: scratch, REVIEW_DESK_DOCKER_TESTS: "1", REVIEW_DESK_DOCKER_RECORDS: records },
    })
    const interrupt = () => {
      if (state.interrupted || !child.pid) return
      state.interrupted = true
      try {
        signalGroup(child.pid, "SIGTERM")
      } catch (error) {
        console.error(error)
      }
    }
    const signals = ["SIGHUP", "SIGINT", "SIGTERM"] as const
    for (const signal of signals) process.on(signal, interrupt)
    try {
      const result: unknown[] = await once(child, "close")
      if (typeof result[0] === "number") code = result[0]
      if (state.interrupted) console.error(`Docker tests interrupted (${String(result[0] ?? result[1])})`)
      else if (code !== 0) console.error(`Docker tests exited ${String(code)}`)
      try {
        // Vitest can exit while a fork or a Docker command is still using the scratch directory.
        if (!child.pid) throw new Error("Missing Docker test process group")
        if (signalGroup(child.pid, 0)) {
          signalGroup(child.pid, "SIGTERM")
          if (signalGroup(child.pid, 0)) throw new Error("Docker test processes still active")
        }
      } catch (error) {
        remove = undefined
        console.error(`Cannot confirm exit of Docker test group ${String(child.pid)}. Retained ${scratch} and ${records} for manual recovery.`, error)
        return code || 1
      }
      try {
        recoverDockerResources(records)
      } catch (error) {
        remove = scratch
        console.error(`Docker cleanup failed. Retained records in ${records}`, error)
        return code || 1
      }
    } finally {
      for (const signal of signals) process.off(signal, interrupt)
    }
  } finally {
    if (remove) rmSync(remove, { recursive: true, force: true })
  }
  return state.interrupted ? 1 : code
}

if (import.meta.main) {
  process.exitCode = await runDockerTests([
    "run", "--bun", "vitest", "run", "--isolate", "--pool=forks", "--no-file-parallelism", "test/docker", ...Bun.argv.slice(2),
  ])
}
