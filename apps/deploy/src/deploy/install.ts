import { basename, join } from "node:path"
import { Effect, Option } from "effect"
import { bindSources } from "../compose/model.ts"
import type { NasConfig } from "../config/nas-config.ts"
import type { NasKey } from "../config/nas-fields.ts"
import { ConfigInvalid } from "../config/read.ts"
import { conflictsOf, SettingsConflict } from "../config/conflict.ts"
import { Dsm } from "../dsm/client.ts"
import { dsmCodes } from "../dsm/envelope.ts"
import { login } from "../dsm/session.ts"
import { sharePath } from "../dsm/apis.ts"
import { createFolders, folderInfo, removeFile, uploadFile } from "../dsm/files.ts"
import { importImages, imagesPresent } from "../dsm/images.ts"
import { buildAndStart, createProject, findProject, projectStatus, stopProject, updateProject } from "../dsm/projects.ts"
import { adminGuide } from "../guide/admin.ts"
import { resticGuide } from "../guide/nas.ts"
import { instruct, waitForOperator } from "../guide/print.ts"
import { keyGuide, nodeAddress } from "../guide/tailscale.ts"
import { preparePackage, type NasPackage } from "../package/assemble.ts"
import { createMissingSecrets } from "../package/secrets.ts"
import { config } from "../settings.ts"
import { say } from "../terminal/report.ts"
import { ensureProjectFolder } from "./folders.ts"
import { readStored, resolveSettings } from "./settings.ts"
import { confirmTailnet } from "./tailnet.ts"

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

// First install or update of the Container Manager project, with the operator's steps where they fall due.
export const installProject = Effect.fnUntraced(function* (
  known: ReadonlyMap<NasKey, string>,
  asked: ReadonlySet<NasKey>,
  folder: string,
  account: string,
  work: string,
  where: string,
  funnel: boolean,
) {
  const initialFolderState = yield* ensureProjectFolder(folder, account)
  const { path, stored } = yield* readStored(folder)
  const input = new Map(known)
  if (funnel) {
    if (Option.isSome(stored)) input.delete("ACCESS")
    else input.set("ACCESS", "public")
  }
  const original = yield* resolveSettings(input, asked, stored, path)
  const settings = funnel ? { ...original, ACCESS: "public" } : original
  if (settings.ACCESS === "public") {
    yield* say(`Funnel: a Desk és a HTML az internetről is elérhető lesz. A Tailscale szabályzatban a(z) ${settings.TS_TAG} címkének funnel jogosultság kell.`)
  }
  yield* say(`Cél: ${settings.NAS_DIR} • ${nodeAddress(settings, settings.TS_DESK_HOSTNAME)} • ${nodeAddress(settings, settings.TS_HTML_HOSTNAME)}`)
  if (Option.isNone(yield* folderInfo(settings.DATA_DIR))) {
    return yield* new ConfigInvalid({ source: settings.NAS_DIR, problems: [{
      key: "DATA_DIR", message: `A File Stationben hozd létre ezt a mappát: ${settings.DATA_DIR}. Adj írási és olvasási jogot ennek a felhasználónak: ${settings.APP_USER}.`,
    }] })
  }
  const pkg = yield* preparePackage(settings, work)
  // Refresh the inventory after the local build. Retry only the read, never a project mutation.
  const refresh = readStored(folder).pipe(Effect.catchTag("DsmRefused", Effect.fnUntraced(function* (error) {
    if (error.code === undefined || !dsmCodes.expiredSession.includes(error.code)) return yield* error
    yield* Dsm.use((dsm) => dsm.end)
    yield* say(`A DSM-munkamenet lejárt. Jelentkezz be újra: ${account}.`)
    yield* login(where, account)
    yield* ensureProjectFolder(folder, account, initialFolderState)
    return yield* readStored(folder)
  })))
  const inventory = Effect.gen(function* () {
    const current = yield* refresh
    if (Option.isSome(current.stored) !== Option.isSome(stored)) {
      return yield* new ConfigInvalid({ source: path, problems: [{ key: config.output.settings, message: "építés közben megváltozott" }] })
    }
    if (Option.isSome(current.stored)) {
      const conflicts = conflictsOf(new Map(Object.entries(original)), current.stored.value)
      if (conflicts.length > 0) return yield* new SettingsConflict({ stored: path, conflicts })
    }
    return current.names
  })
  const names = yield* inventory
  const existing = yield* findProject(settings.PROJECT_NAME)
  if (Option.isNone(existing)) {
    yield* say(`Projekt: „${settings.PROJECT_NAME}” még nincs a Container Managerben → telepítés`)
  } else {
    yield* say(`Projekt: ${settings.PROJECT_NAME} (${existing.value}), állapot: ${yield* projectStatus(existing.value)} → frissítés`)
  }
  if (Option.isSome(stored) || Option.isSome(existing)) {
    const missing = [config.output.authEnv, config.output.resticEnv, config.output.postgresPassword].filter((name) => !names.includes(name))
    if (missing.length > 0) return yield* new ConfigInvalid({
      source: settings.NAS_DIR, problems: missing.map((key) => ({ key, message: "hiányzik, frissítés előtt állítsd vissza az eredeti fájlt" })),
    })
  }
  yield* createFolders(bindSources(pkg.model).filter((bound) => bound !== settings.NAS_DIR && bound !== settings.DATA_DIR))
  // A secret goes up only when the NAS has none, so an existing one is never replaced.
  const secrets = yield* createMissingSecrets(work, names)
  for (const file of secrets.files) {
    yield* uploadFile(file, settings.NAS_DIR, false)
    if (basename(file) === config.output.tailscaleEnv) {
      yield* instruct(keyGuide(settings))
      yield* waitForOperator("Ha a NAS-on elmentetted mindkét kulcsot, nyomj Entert.")
    }
    if (basename(file) === config.output.resticEnv && Option.isSome(secrets.resticPassword)) {
      yield* instruct(resticGuide(settings, secrets.resticPassword.value))
      yield* waitForOperator("Ha eltetted, nyomj Entert.")
    }
  }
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
  yield* buildAndStart(id).pipe(Effect.tapErrorTag("WaitLimitExceeded", () =>
    say(`Ellenőrizd az app naplóját. Ha írási hibát látsz, a File Stationben a(z) ${settings.DATA_DIR} mappa Tulajdonságok › Engedély lapján adj olvasási és írási jogot ennek a felhasználónak: ${settings.APP_USER}.`)))
  yield* uploadFile(pkg.files.settings, settings.NAS_DIR)
  yield* confirmTailnet(settings, id)
  if (Option.isNone(existing)) yield* instruct(adminGuide(settings))
  yield* say(`Kész: ${pkg.images.join(", ")} fut a NAS-on. Desk: ${nodeAddress(settings, settings.TS_DESK_HOSTNAME)}`)
})
