import { spawn } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { text } from "node:stream/consumers"
import { ci } from "../config.ts"

export interface Run {
  readonly errors: string
  readonly output: string
  readonly status: number | null
}

export async function withEmptyDirectory<T>(action: (directory: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), "review-desk-audit-"))
  try {
    return await action(directory)
  } finally {
    await rm(directory, { force: true, recursive: true })
  }
}

// Every other variable stays out: one such as npm_config_omit or BUN_CONFIG_REGISTRY would leave packages out without an error.
export function cleanEnvironment(): Record<string, string> {
  return Object.fromEntries(ci.audit.environment.flatMap((name) => {
    const value = process.env[name]
    return value === undefined ? [] : [[name, value]]
  }))
}

export async function runProgram(command: string, args: readonly string[], options: {
  readonly directory: string
  readonly environment?: Readonly<Record<string, string>>
  readonly input?: string
}): Promise<Run> {
  const child = spawn(command, args, { cwd: options.directory, env: options.environment, stdio: "pipe" })
  const ended = new Promise<number | null>((resolve, reject) => { child.on("error", reject).on("close", resolve) })
  // A program that ends before it has read its input closes the pipe. Its status and its output say why.
  const inputErrors: string[] = []
  child.stdin.on("error", (error) => { inputErrors.push(String(error)) })
  child.stdin.end(options.input)
  const [output, errors, status] = await Promise.all([text(child.stdout), text(child.stderr), ended])
  return { errors: [errors, ...inputErrors].join(""), output, status }
}
