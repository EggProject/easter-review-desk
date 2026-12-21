import { basename, join } from "node:path"
import { Effect, Option } from "effect"
import { bindSources } from "../compose/model.ts"
import type { NasConfig } from "../config/nas-config.ts"
import { checkPrivacy } from "./privacy.ts"
import { sharePath } from "../dsm/apis.ts"
import { createFolders, listNames, removeFile, uploadFile } from "../dsm/files.ts"
import { importImages, imagesPresent } from "../dsm/images.ts"
import { buildAndStart, createProject, findProject, projectStatus, stopProject, updateProject } from "../dsm/projects.ts"
import type { NasPackage } from "../package/assemble.ts"
import { config } from "../settings.ts"
import { say } from "../terminal/report.ts"

const uploadImages = Effect.fnUntraced(function* (settings: NasConfig, pkg: NasPackage) {
  if (yield* imagesPresent(pkg.images)) {
    yield* say(`Az image már a NAS-on van (${pkg.images.join(", ")}): a feltöltés és az import kimarad.`)
    return
  }
  yield* uploadFile(pkg.archive, settings.NAS_DIR)
  const uploaded = join(settings.NAS_DIR, basename(pkg.archive))
  yield* importImages(uploaded, pkg.images)
  // The imported archive is in the Container Manager now; the uploaded file is removed.
  yield* removeFile(uploaded)
})

// A secret file goes up only when the NAS has none: an existing restic or PostgreSQL password is never replaced.
const uploadSecrets = Effect.fnUntraced(function* (settings: NasConfig, pkg: NasPackage, present: readonly string[]) {
  const { auth, tailscale, restic, postgres } = pkg.secrets
  for (const file of postgres === undefined ? [tailscale, restic, auth] : [tailscale, restic, auth, postgres]) {
    if (present.includes(basename(file))) yield* say(`${basename(file)}: már a NAS-on van, nem töltöm fel újra.`)
    else yield* uploadFile(file, settings.NAS_DIR, false)
  }
})

// First install or update of the Container Manager project, in the order the installer reports.
export const installProject = Effect.fnUntraced(function* (settings: NasConfig, pkg: NasPackage, account: string) {
  const existing = yield* findProject(settings.PROJECT_NAME)
  if (Option.isNone(existing)) {
    yield* say(`Projekt: „${settings.PROJECT_NAME}” még nincs a Container Managerben → telepítés`)
  } else {
    yield* say(`Projekt: ${settings.PROJECT_NAME} (${existing.value}), állapot: ${yield* projectStatus(existing.value)} → frissítés`)
  }
  yield* createFolders([settings.NAS_DIR, ...bindSources(pkg.model).filter((folder) => folder !== settings.NAS_DIR)])
  yield* checkPrivacy(settings.NAS_DIR, account)
  yield* uploadSecrets(settings, pkg, yield* listNames(settings.NAS_DIR))
  const serveFolder = join(settings.NAS_DIR, config.nas.serveFolder)
  yield* uploadFile(pkg.files.serveDesk, serveFolder)
  yield* uploadFile(pkg.files.serveHtml, serveFolder)
  yield* uploadImages(settings, pkg)
  const id = Option.isNone(existing)
    ? yield* createProject(settings.PROJECT_NAME, sharePath(settings.NAS_DIR), pkg.compose)
    : existing.value
  if (Option.isSome(existing)) {
    yield* stopProject(id)
    yield* updateProject(id, pkg.compose)
  }
  yield* buildAndStart(id)
  yield* say(`Kész: ${pkg.images.join(", ")} fut a NAS-on. Desk: https://${settings.TS_DESK_HOSTNAME}.${settings.TAILNET}`)
})
