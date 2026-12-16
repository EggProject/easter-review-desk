import { spawn } from "node:child_process"
import type { ChildProcess } from "node:child_process"
import { resolve } from "node:path"

export const compilerRuntimeAliasSource =
  '{ find: /^react-compiler-runtime$/, replacement: "react/compiler-runtime" }'

export interface StartedService {
  readonly line: unknown
  stop(): Promise<void>
}

export function startService(entry: string, args: readonly string[] = []): Promise<StartedService> {
  const repositoryRoot = resolve(import.meta.dirname, "../../../..")
  const child = spawn("bun", [resolve(repositoryRoot, entry), ...args], {
    cwd: repositoryRoot,
    stdio: ["ignore", "pipe", "inherit"],
  })
  return new Promise((resolveService, rejectService) => {
    let buffer = ""
    let lineArrived = false
    let firstLineError: Error | undefined
    child.stdout.setEncoding("utf8")
    child.stdout.on("data", (chunk: string) => {
      if (lineArrived) return
      buffer += chunk
      const newline = buffer.indexOf("\n")
      if (newline === -1) return
      try {
        const line: unknown = JSON.parse(buffer.slice(0, newline))
        lineArrived = true
        resolveService({ line, stop: () => stop(child) })
      } catch (error) {
        // the rejection waits for the exit, so the caller never holds a handle that no longer ends a live process
        firstLineError = error instanceof Error ? error : new Error("the first line is not JSON")
        child.kill()
      }
    })
    child.once("exit", (code, signal) => {
      if (lineArrived) return
      rejectService(firstLineError ?? new Error(`the service ended before its first line (code ${String(code)}, signal ${String(signal)})`))
    })
    child.once("error", (error) => {
      if (lineArrived) return
      rejectService(error)
    })
  })
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise((resolveStop) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolveStop()
      return
    }
    child.once("exit", () => {
      resolveStop()
    })
    child.kill()
  })
}
