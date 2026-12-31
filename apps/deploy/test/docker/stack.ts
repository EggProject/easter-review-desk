import { execFileSync, spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import { buildLabel, newBuilder } from "@easter-review-desk/image-build/image-build"
import { removeTag, withBuilder } from "./builder.ts"
import { recordResource } from "./records.ts"
import { parseEnvFile } from "@easter-review-desk/deployment-settings/deployment-settings"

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
  readonly dataFolder: string
  readonly environment: NodeJS.ProcessEnv
  readonly values: ReadonlyMap<string, string>
  readonly desk: string
  compose(...args: string[]): string
  attempt(...args: string[]): { readonly status: number | null; readonly output: string }
  down(): void
}

export async function makeStack(name: string, changes: Readonly<Record<string, string>> = {}): Promise<Stack> {
  const folder = mkdtempSync(join(tmpdir(), `rd-${name}-`))
  // Docker would create a missing bind source as root, outside the app user's control.
  const dataFolder = join(folder, "data")
  mkdirSync(dataFolder, { mode: 0o700 })
  const { uid, gid } = statSync(dataFolder)
  if (uid === 0) throw new Error("Run local Compose checks as a non-root user")
  const values = new Map(localEnv)
  const project = newBuilder()
  values.set("PROJECT_NAME", project)
  values.set("APP_IMAGE", project + "-app:local")
  values.set("BACKUP_IMAGE", project + "-backup:local")
  values.set("DATA_DIR", dataFolder)
  values.set("PUID", String(uid))
  values.set("PGID", String(gid))
  values.set("BACKUP_DIR", join(folder, "backup"))
  values.set("DESK_PORT", changes.DESK_PORT ?? String(await freePort()))
  values.set("HTML_PORT", changes.HTML_PORT ?? String(await freePort()))
  for (const [key, value] of Object.entries(changes)) values.set(key, value)
  const env = join(folder, "test.env")
  writeFileSync(env, [...values].map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n") + "\n")
  // Shell variables otherwise override --env-file, including the project and image names used by down.
  const owner = values.get("PROJECT_NAME") ?? project
  const environment = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !values.has(key))),
    COMPOSE_PROJECT_NAME: owner,
  }
  const overlay = join(folder, "labels.json")
  const service = { build: { labels: [buildLabel(owner)] }, pull_policy: "never" }
  writeFileSync(overlay, JSON.stringify({ services: { app: service, backup: service } }))
  const base = ["compose", "--env-file", env, "-f", composeFile, "-f", overlay]
  let released: (() => void) | undefined
  const attempt = (...args: string[]) => {
    const result = spawnSync("docker", [...base, ...args], { env: environment, encoding: "utf8" })
    return { status: result.status, output: `${result.stdout}${result.stderr}` }
  }
  const compose = (...args: string[]) => execFileSync("docker", [...base, ...args], { env: environment, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
  return {
    env,
    dataFolder,
    environment,
    values,
    desk: `http://127.0.0.1:${values.get("DESK_PORT") ?? ""}`,
    compose: (...args) => {
      if (!args.includes("--build")) return compose(...args)
      released ??= recordResource("stack", owner)
      withBuilder((builder) => { compose("build", "--builder", builder) })
      return compose(...args.map(arg => arg === "--build" ? "--no-build" : arg))
    },
    attempt,
    down: () => {
      const errors: unknown[] = []
      try {
        compose("down", "--volumes")
      } catch (error) {
        errors.push(error)
      }
      for (const key of ["APP_IMAGE", "BACKUP_IMAGE"]) {
        const image = values.get(key)
        if (!image) continue
        try {
          removeTag(image, owner)
        } catch (error) {
          errors.push(error)
        }
      }
      if (errors.length) throw new AggregateError(errors, `Compose cleanup failed for ${owner}`)
      released?.()
    },
  }
}

// The snapshots of the stack's repository, read with the backup image.
const decodeSnapshots = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ id: Schema.String, paths: Schema.Array(Schema.String) })))
export const snapshots = (stack: Stack) =>
  decodeSnapshots(JSON.parse(stack.compose("exec", "-T", "backup", "restic", "snapshots", "--json")))
