import { type ImageOperations, type LocalBuilder } from "@easter-review-desk/deployment-settings/deployment-settings"
import { preparePackage } from "./package/assemble.ts"
import { acquireBuild, releaseBuild } from "./package/build-session.ts"
import { createMissingSecrets } from "./package/secrets.ts"
import { workFolder } from "./package/work.ts"

export const imageBuild = { preparePackage, createMissingSecrets, workFolder } satisfies ImageOperations
export const localBuilder = { acquireBuild, releaseBuild } satisfies LocalBuilder

export { buildImagesForCheck } from "./build-images.ts"
export { readArchive } from "./package/archive.ts"
export { imageNames } from "./package/images.ts"
export { withTagReservation } from "./package/tag-reservation.ts"
export { verifyArchive } from "./package/verify.ts"
export { buildLabel, containsBuilderNode, createBuilder, inspectBuilder, newBuilder, removeBuilder } from "./process/builder.ts"
export { runDocker } from "./process/docker.ts"
export { dockerProgress } from "./terminal/docker-progress.ts"
