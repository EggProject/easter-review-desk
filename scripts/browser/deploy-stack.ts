import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { parseEnv } from "node:util"
import { Schema } from "effect"
import { appFields, deploy } from "../../packages/test-kit/browser/docker-deploy/config.ts"

const root = resolve(import.meta.dirname, "../..")
const local = Schema.decodeUnknownSync(Schema.Struct({
  BUN_IMAGE: Schema.NonEmptyString, TZ: Schema.NonEmptyString,
}))
const service = Schema.decodeUnknownSync(Schema.Struct({
  services: Schema.Record(Schema.String, Schema.Unknown),
}))
const app = Schema.decodeUnknownSync(Schema.Struct({
  build: Schema.Struct({ dockerfile: Schema.String }),
  ...appFields,
}))

function docker(...args: string[]): string {
  return execFileSync("docker", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim()
}

export interface DeployStack {
  readonly dockerArgs: readonly string[]
  stop(): void
}

// The browser step has Buildx and the engine. Read the local app settings without a Compose plugin.
export function startDeployStack(platform: string): DeployStack {
  const values = parseEnv(readFileSync(join(root, deploy.envFile), "utf8"))
  const { BUN_IMAGE, TZ } = local(values)
  const template = readFileSync(join(root, deploy.composeFile), "utf8")
  const { build, command, healthcheck } = app(service(Bun.YAML.parse(template)).services[deploy.service])
  const work = realpathSync(mkdtempSync(join(tmpdir(), "review-deploy-")))
  const network = `${deploy.projectPrefix}-${randomBytes(6).toString("hex")}`
  let created = false
  const stop = () => {
    try {
      if (created) {
        const ids = docker("ps", "--all", "--quiet", "--filter", `label=${network}`)
        if (ids) docker("rm", "--force", ...ids.split("\n"))
      }
    } finally {
      try {
        if (created) docker("network", "rm", network)
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
    }
  }
  try {
    // Override the Dockerfile's build stage with only the verified platform-independent outputs.
    const assets = join(work, "assets")
    for (const dir of ["apps/web/dist", "apps/server/dist/html"]) {
      cpSync(join(root, dir), join(assets, "src", dir), { recursive: true })
    }
    const id = docker("buildx", "build", "--platform", platform, "--load", "--quiet",
      "--build-context", `build=${assets}`, "--build-arg", `BUN_IMAGE=${BUN_IMAGE}`, "--file", build.dockerfile, root)
    if (!/^sha256:[a-f0-9]{64}$/.test(id) ||
      docker("image", "inspect", "--format", "{{.Id}} {{.Os}}/{{.Architecture}}", id) !== `${id} ${platform}`) {
      throw new Error(`unverified app image ${id}`)
    }
    const data = join(work, "data")
    mkdirSync(data)
    docker("network", "create", network)
    created = true
    const target = JSON.stringify({
      network, image: id, data, user: `${String(process.getuid?.())}:${String(process.getgid?.())}`,
      timezone: TZ, command, healthcheck,
    })
    return {
      dockerArgs: ["--network", network, "-v", `${data}:${data}`, "-v", `${deploy.socket}:${deploy.socket}`, "-e", `${deploy.targetVariable}=${target}`],
      stop,
    }
  } catch (error) {
    stop()
    throw error
  }
}
