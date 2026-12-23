import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"
import { text } from "node:stream/consumers"

export const workflow = readFileSync(new URL("../../../../.github/workflows/release.yml", import.meta.url), "utf8")
export const titleWorkflow = readFileSync(new URL("../../../../.github/workflows/pull-request-title.yml", import.meta.url), "utf8")

function script(workflow: string, name: string): string {
  const step = workflow.split("\n      - ").find((part) => part.startsWith(`name: ${name}\n`))
  const run = step?.split("\n        run: ")[1]
  if (run === undefined) throw new Error(`Missing run script for ${name}`)
  return run.replace(/^\|\n/u, "").replace(/^ {10}/gmu, "")
}

// Runs a step the way GitHub does: bash -e in the checkout.
export async function runStep(source: string, name: string, cwd: string, env: NodeJS.ProcessEnv) {
  const child = spawn("bash", ["-e", "-c", script(source, name)], { cwd, env, stdio: ["ignore", "pipe", "pipe"] })
  const closed = new Promise<number | null>((resolve, reject) => { child.on("error", reject).on("close", resolve) })
  const [stdout, stderr, status] = await Promise.all([text(child.stdout), text(child.stderr), closed])
  return { status, output: stdout + stderr }
}
