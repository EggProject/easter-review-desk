import { dirname, join } from "node:path"
import { Effect, Schema } from "effect"
import type { NasConfig } from "../config/nas-config.ts"
import { capture } from "../process/command.ts"
import { runDocker } from "../process/docker.ts"
import { repositoryRoot, source } from "../paths.ts"
import { config } from "../settings.ts"
import { say } from "../terminal/report.ts"
import { ImagePlatformMismatch } from "./verify.ts"

export const imageNames = (settings: NasConfig, tag: string) =>
  [`${settings.APP_IMAGE}:${tag}`, `${settings.BACKUP_IMAGE}:${tag}`] satisfies [string, string]

export class PlatformUnknown extends Schema.TaggedError<PlatformUnknown>()("PlatformUnknown", { image: Schema.String }) {
  override get message() {
    return `a(z) ${this.image} image platformja nem olvasható`
  }
}

// Builds both images for the NAS platform, checks their platform and saves them into one archive.
export const buildImages = Effect.fnUntraced(function* (settings: NasConfig, tag: string, folder: string) {
  const [app, backup] = imageNames(settings, tag)
  const platform = settings.PLATFORM
  yield* say(`Az app image építése: ${app} (${platform})`)
  yield* runDocker("buildx build", app, ["--platform", platform, "--build-arg", `BUN_IMAGE=${settings.BUN_IMAGE}`,
    "-f", source("dockerfile"), "--load", "-t", app, repositoryRoot])
  yield* say(`A mentő image építése: ${backup} (${platform})`)
  yield* runDocker("buildx build", backup, ["--platform", platform, "--build-arg", `RESTIC_BASE_IMAGE=${settings.RESTIC_BASE_IMAGE}`,
    "-f", source("backupDockerfile"), "--load", "-t", backup, dirname(source("backupDockerfile"))])
  for (const image of [app, backup]) {
    const found = (yield* capture("docker", ["image", "inspect", "--platform", platform, "--format", "{{.Os}}/{{.Architecture}}", image])).trim()
    if (found === "") return yield* new PlatformUnknown({ image })
    if (found !== platform) return yield* new ImagePlatformMismatch({ image, found, expected: platform })
  }
  const archive = join(folder, config.output.images)
  yield* runDocker("save", config.output.images, ["--platform", platform, "-o", archive, app, backup])
  yield* say(`Az image-csomag kész: ${config.output.images}`)
})
