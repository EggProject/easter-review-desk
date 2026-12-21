import { Effect, Option } from "effect"
import type { NasConfig } from "../config/nas-config.ts"
import { findProject, projectStatus } from "../dsm/projects.ts"
import { checkPrivacy } from "./privacy.ts"
import { say } from "../terminal/report.ts"

// --check: only reads. It prints the state of the project and changes nothing.
export const checkProject = Effect.fnUntraced(function* (settings: NasConfig, account: string) {
  const id = yield* findProject(settings.PROJECT_NAME)
  if (Option.isNone(id)) {
    yield* say(`Projekt: „${settings.PROJECT_NAME}” még nincs a Container Managerben → telepítés következne`)
    yield* say(`A telepítés előtt csak a telepítő rendszergazda számára hozzáférhető mappát készíts elő: ${settings.NAS_DIR}`)
  } else {
    yield* say(`Projekt: ${settings.PROJECT_NAME} (${id.value}), állapot: ${yield* projectStatus(id.value)} → frissítés következne`)
    yield* checkPrivacy(settings.NAS_DIR, account)
  }
  yield* say("Ellenőrzés kész; nem változtattam semmit.")
})
