import { Effect, Option } from "effect"
import { askMissing } from "../config/ask.ts"
import { completeSettings } from "../config/complete.ts"
import { conflictsOf, SettingsConflict } from "../config/conflict.ts"
import { accessKeys, nasKeys, type NasKey } from "../config/nas-fields.ts"
import { ConfigInvalid, parseSettings } from "../config/read.ts"
import type { FolderOperations } from "./operations.ts"
import { appUserGuide } from "../guide/nas.ts"
import { instruct } from "../guide/print.ts"
import { Deployment } from "../paths.ts"
import { say } from "../terminal/report.ts"

// The file names in the project folder and the settings the last install stored there, if any.
export const readStored = Effect.fnUntraced(function* <Session>(
  { listNames, downloadText }: Pick<FolderOperations<Session>, "listNames" | "downloadText">, folder: string,
) {
  const { config } = yield* Deployment
  const names = yield* listNames(folder)
  const path = `${folder}/${config.output.settings}`
  const stored = names.includes(config.output.settings)
    ? Option.some(yield* parseSettings(yield* downloadText(path), path))
    : Option.none<ReadonlyMap<NasKey, string>>()
  if (Option.isSome(stored)) {
    const values = stored.value
    const problems = nasKeys.flatMap((key) => {
      const access = accessKeys.includes(key)
      if (!access && key !== "TS_TAG" && !values.has(key)) return [{ key, message: "hiányzik" }]
      return access && values.has(key) ? [{ key, message: "nem tárolható" }] : []
    })
    if (problems.length > 0) return yield* new ConfigInvalid({ source: path, problems })
  }
  return { names, path, stored }
})

const beforeUser = nasKeys.slice(0, nasKeys.indexOf("PUID"))

// The settings of this run. An update reads them back from the NAS and stops on a given value that differs;
// a first install asks every value the settings file lacks, with the steps for the app user before its IDs.
export const resolveSettings = Effect.fnUntraced(function* (
  known: ReadonlyMap<NasKey, string>,
  asked: ReadonlySet<NasKey>,
  stored: Option.Option<ReadonlyMap<NasKey, string>>,
  path: string,
) {
  if (Option.isSome(stored)) {
    const conflicts = conflictsOf(known, stored.value)
    if (conflicts.length > 0) return yield* new SettingsConflict({ stored: path, conflicts })
    yield* say(`Frissítés: a beállításokat a NAS-ról olvastam vissza (${path}).`)
    // Only the tag is new. Missing original settings still indicate a damaged file.
    return yield* completeSettings(yield* askMissing(["TS_TAG"], new Map([...known, ...stored.value])), path)
  }
  yield* say(`Első telepítés: a(z) ${path} még nincs meg, ezért a hiányzó beállításokat most kérdezem meg.`)
  const { config } = yield* Deployment
  const initial = new Map(known)
  initial.set("DB", config.defaults.DB ?? "postgres")
  const first = yield* askMissing(beforeUser, initial, asked)
  if (!first.values.has("PUID") || !first.values.has("PGID")) yield* instruct(appUserGuide(first.values.get("APP_USER") ?? ""))
  return yield* completeSettings(yield* askMissing(nasKeys, first.values, first.asked), "a megadott beállítások")
})
