import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { parseEnvFile } from "../../src/config/env-file.ts"

// One local Compose stack of the real images in a private project, data folder and backup folder.
const docker = fileURLToPath(new URL("../../docker/", import.meta.url))
export const composeFile = join(docker, "compose.yaml")
export const localEnv = parseEnvFile(readFileSync(join(docker, "local.env"), "utf8")).values


export const freePort = () => new Promise<number>((resolve, reject) => {
  const server = createServer()
  server.once("error", reject)
  server.listen(0, "127.0.0.1", () => {
    const address = server.address()
    server.close(() => { resolve(typeof address === "object" && address !== null ? address.port : 0) })
  })
})

export interface Stack {
  readonly env: string
  readonly values: ReadonlyMap<string, string>
  readonly desk: string
  compose(...args: string[]): string
  attempt(...args: string[]): { readonly status: number | null; readonly output: string }
  down(): void
}

export async function makeStack(name: string, changes: Readonly<Record<string, string>> = {}): Promise<Stack> {
  const folder = mkdtempSync(join(tmpdir(), `rd-${name}-`))
  const values = new Map(localEnv)
  const project = basename(folder).toLowerCase()
  values.set("PROJECT_NAME", project)
  values.set("APP_IMAGE", project + "-app")
  values.set("BACKUP_IMAGE", project + "-backup")
  values.set("DATA_DIR", join(folder, "data"))
  values.set("BACKUP_DIR", join(folder, "backup"))
  values.set("DESK_PORT", String(await freePort()))
  values.set("HTML_PORT", String(await freePort()))
  for (const [key, value] of Object.entries(changes)) values.set(key, value)
  const env = join(folder, "test.env")
  writeFileSync(env, [...values].map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n") + "\n")
  const base = ["compose", "--env-file", env, "-f", composeFile]
  const attempt = (...args: string[]) => {
    const result = spawnSync("docker", [...base, ...args], { encoding: "utf8" })
    return { status: result.status, output: `${result.stdout}${result.stderr}` }
  }
  return {
    env,
    values,
    desk: `http://127.0.0.1:${values.get("DESK_PORT") ?? ""}`,
    compose: (...args) => execFileSync("docker", [...base, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }),
    attempt,
    down: () => { attempt("down", "--volumes", "--remove-orphans", "--rmi", "all") },
  }
}

// The snapshots of the stack's repository, read with the backup image.
const decodeSnapshots = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ id: Schema.String, paths: Schema.Array(Schema.String) })))
export const snapshots = (stack: Stack) =>
  decodeSnapshots(JSON.parse(stack.compose("exec", "-T", "backup", "restic", "snapshots", "--json")))
