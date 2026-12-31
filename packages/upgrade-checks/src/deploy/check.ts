import { Effect, Option } from "effect"
import {
  conflictsOf, describeFolder, folderGuide, inspectProjectFolder, instruct, type NasKey, readStored,
  say, SettingsConflict,
} from "@easter-review-desk/deployment-settings/deployment-settings"
import { folderInfo, downloadText, listNames } from "../dsm/files.ts"
import { findProject, projectStatus } from "../dsm/projects.ts"

// --check: only reads. It prints the state of the project folder and the project, and changes nothing.
export const checkProject = Effect.fnUntraced(function* (folder: string, account: string, known: ReadonlyMap<NasKey, string>) {
  const found = yield* inspectProjectFolder(folderInfo, folder, account)
  yield* say(describeFolder(folder, account, found))
  if (found._tag === "Open" || found._tag === "Missing") yield* instruct(folderGuide(folder, account, found))
  if (found._tag !== "Missing") {
    const { path, stored } = yield* readStored({ downloadText, listNames }, folder)
    if (Option.isSome(stored)) {
      const conflicts = conflictsOf(known, stored.value)
      if (conflicts.length > 0) return yield* new SettingsConflict({ stored: path, conflicts })
    }
    const name = Option.flatMap(stored, (values) => Option.fromNullishOr(values.get("PROJECT_NAME")))
    if (Option.isNone(name)) {
      yield* say(`Nincs tárolt beállítás (${path}) → első telepítés következne`)
    } else {
      const id = yield* findProject(name.value)
      yield* say(Option.isNone(id)
        ? `Projekt: „${name.value}” még nincs a Container Managerben → telepítés következne`
        : `Projekt: ${name.value} (${id.value}), állapot: ${yield* projectStatus(id.value)} → frissítés következne`)
    }
  }
  yield* say("Ellenőrzés kész; nem változtattam semmit.")
})
