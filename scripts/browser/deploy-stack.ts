import { buildImage, createNetwork, removeContainers, removeImage, Resources, temporaryImage } from "./docker-resources.ts"
import { randomBytes } from "node:crypto"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { parseEnv } from "node:util"
import { Schema } from "effect"
import { appFields, deploy, postgresFields } from "../../packages/test-kit/browser/docker-deploy/config.ts"

const root = resolve(import.meta.dirname, "../..")
const local = Schema.decodeUnknownSync(Schema.Struct({
  BUN_IMAGE: Schema.NonEmptyString, TZ: Schema.NonEmptyString,
  POSTGRES_IMAGE: Schema.String.check(Schema.isPattern(/^postgres:\d+\.\d+-[a-z]+@sha256:[a-f0-9]{64}$/)),
}))
const service = Schema.decodeUnknownSync(Schema.Struct({
  services: Schema.Record(Schema.String, Schema.Unknown),
}))
const app = Schema.decodeUnknownSync(Schema.Struct({
  build: Schema.Struct({ dockerfile: Schema.String }),
  ...appFields,
}))

export interface DeployStack {
  readonly dockerArgs: readonly string[]
  stop(): void
}

// The browser step has Buildx and the engine. Read the local app settings without a Compose plugin.
export function startDeployStack(platform: string): DeployStack {
  const values = parseEnv(readFileSync(join(root, deploy.envFile), "utf8"))
  const { BUN_IMAGE, POSTGRES_IMAGE, TZ } = local(values)
  const template = readFileSync(join(root, deploy.composeFile), "utf8")
  const { services } = service(Bun.YAML.parse(template))
  const { build, command, healthcheck } = app(services[deploy.service])
  const postgres = Schema.decodeUnknownSync(Schema.Struct(postgresFields))(services.postgres)
  const work = realpathSync(mkdtempSync(join(tmpdir(), "review-deploy-")))
  const network = `${deploy.projectPrefix}-${randomBytes(6).toString("hex")}`
  const resources = new Resources()
  resources.defer(() => { rmSync(work, { recursive: true, force: true }) })
  try {
    // Override the Dockerfile's build stage with only the verified platform-independent outputs.
    const assets = join(work, "assets")
    for (const dir of ["apps/web/dist", "packages/hyper-transport/dist/html"]) {
      cpSync(join(root, dir), join(assets, "src", dir), { recursive: true })
    }
    const reference = temporaryImage()
    resources.defer(() => { removeImage(reference) })
    const id = buildImage(reference, platform, [
      "--build-context", `build=${assets}`, "--build-arg", `BUN_IMAGE=${BUN_IMAGE}`, "--file", build.dockerfile, root,
    ])
    const postgresReference = temporaryImage()
    resources.defer(() => { removeImage(postgresReference) })
    const databaseImage = buildImage(postgresReference, platform, ["--file", "-", work], "FROM " + POSTGRES_IMAGE + "\n")
    const password = join(work, "postgres_password")
    writeFileSync(password, randomBytes(32).toString("hex"), { mode: 0o444, flag: "wx" })
    const data = join(work, "data")
    mkdirSync(data)
    createNetwork(resources, network)
    resources.defer(() => { removeContainers(network) })
    const target = JSON.stringify({
      network, image: id, data, user: `${String(process.getuid?.())}:${String(process.getgid?.())}`,
      timezone: TZ, command, healthcheck, postgres: { ...postgres, image: databaseImage },
    })
    return {
      dockerArgs: [
        "--network", network, "-v", `${data}:${data}`, "-v", `${deploy.socket}:${deploy.socket}`,
        "-v", `${password}:${postgres.environment.POSTGRES_PASSWORD_FILE}:ro`, "-e", `${deploy.targetVariable}=${target}`,
      ],
      stop: () => { resources.close() },
    }
  } catch (error) {
    resources.close(error)
    throw error
  }
}
