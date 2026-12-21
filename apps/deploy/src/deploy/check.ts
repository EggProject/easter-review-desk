import { Effect, Option } from "effect"
import type { NasKey } from "../config/nas-fields.ts"
import { conflictsOf, SettingsConflict } from "../config/conflict.ts"
import { findProject, projectStatus } from "../dsm/projects.ts"
import { instruct } from "../guide/print.ts"
import { say } from "../terminal/report.ts"
import { describeFolder, folderGuide, inspectProjectFolder } from "./folders.ts"
import { readStored } from "./settings.ts"

// --check: only reads. It prints the state of the project folder and the project, and changes nothing.
export const checkProject = Effect.fnUntraced(function* (folder: string, account: string, known: ReadonlyMap<NasKey, string>) {
  const found = yield* inspectProjectFolder(folder, account)
  yield* say(describeFolder(folder, account, found))
  if (found._tag === "Open" || found._tag === "Missing") yield* instruct(folderGuide(folder, account, found))
  if (found._tag !== "Missing") {
    const { path, stored } = yield* readStored(folder)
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
