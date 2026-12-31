import { dirname, join } from "node:path"
import { Effect, Schema } from "effect"
import { capture, Deployment, type NasConfig, say } from "@easter-review-desk/deployment-settings/deployment-settings"
import { runDocker } from "../process/docker.ts"
import { buildLabel } from "../process/builder.ts"
import { withTagReservation } from "./tag-reservation.ts"
import { acquireBuild, ImageInUse, imagePresent, releaseBuild } from "./build-session.ts"
import { ImagePlatformMismatch } from "./verify.ts"

export type ImageSettings = Pick<NasConfig, "APP_IMAGE" | "BACKUP_IMAGE" | "PLATFORM" | "BUN_IMAGE" | "RESTIC_BASE_IMAGE">

export const imageNames = (settings: Pick<ImageSettings, "APP_IMAGE" | "BACKUP_IMAGE">, tag: string) =>
  [`${settings.APP_IMAGE}:${tag}`, `${settings.BACKUP_IMAGE}:${tag}`] satisfies [string, string]

export class PlatformUnknown extends Schema.TaggedError<PlatformUnknown>()("PlatformUnknown", { image: Schema.String }) {
  override get message() {
    return `a(z) ${this.image} image platformja nem olvasható`
  }
}

// Builds both images for the NAS platform, checks their platform and saves them into one archive.
export const buildImages = (settings: NasConfig, tag: string, folder: string) => {
  const images = imageNames(settings, tag)
  return withTagReservation(tag, Effect.acquireUseRelease(acquireBuild(images),
    builder => saveImages(settings, images, folder, builder), builder => releaseBuild(images, builder)))
}

// Proves that both images build with the installer's own commands, then removes them.
export const checkImages = (settings: ImageSettings, tag: string) => {
  const images = imageNames(settings, tag)
  return Effect.acquireUseRelease(acquireBuild(images),
    builder => loadImages(settings, images, builder), builder => releaseBuild(images, builder))
}

const loadImages = Effect.fnUntraced(function* (settings: ImageSettings, [app, backup]: [string, string], builder: string) {
  const { repositoryRoot, source } = yield* Deployment
  const options = ["--builder", builder, "--label", buildLabel(builder)]
  const platform = settings.PLATFORM
  yield* say(`Az app image építése: ${app} (${platform})`)
  yield* runDocker("buildx build", app, [...options, "--platform", platform, "--build-arg", `BUN_IMAGE=${settings.BUN_IMAGE}`,
    "-f", source("dockerfile"), "--load", "-t", app, repositoryRoot])
  yield* say(`A mentő image építése: ${backup} (${platform})`)
  yield* runDocker("buildx build", backup, [...options, "--platform", platform, "--build-arg", `RESTIC_BASE_IMAGE=${settings.RESTIC_BASE_IMAGE}`,
    "-f", source("backupDockerfile"), "--load", "-t", backup, dirname(source("backupDockerfile"))])
  for (const image of [app, backup]) {
    const found = (yield* capture("docker", ["image", "inspect", "--platform", platform, "--format", "{{.Os}}/{{.Architecture}}", image])).trim()
    if (found === "") return yield* new PlatformUnknown({ image })
    if (found !== platform) return yield* new ImagePlatformMismatch({ image, found, expected: platform })
  }
})

const saveImages = Effect.fnUntraced(function* (settings: NasConfig, images: [string, string], folder: string, builder: string) {
  yield* loadImages(settings, images, builder)
  for (const image of images) {
    if (!(yield* imagePresent(image, builder))) return yield* new ImageInUse({ image })
  }
  const { config } = yield* Deployment
  const archive = join(folder, config.output.images)
  yield* runDocker("save", config.output.images, ["--platform", settings.PLATFORM, "-o", archive, ...images])
  yield* say(`Az image-csomag kész: ${config.output.images}`)
})
