import { Schema } from "effect"
import type { NasKey } from "./nas-fields.ts"

export class SettingsConflict extends Schema.TaggedError<SettingsConflict>()("SettingsConflict", {
  stored: Schema.String,
  conflicts: Schema.Array(Schema.Struct({ key: Schema.String, stored: Schema.String, given: Schema.String })),
}) {
  override get message() {
    return [
      `a megadott beállítás ütközik a NAS-on tárolttal (${this.stored}):`,
      ...this.conflicts.map(({ key, stored, given }) => `  ${key}: a NAS-on ${stored}, megadva ${given}`),
      "Hagyd ki ezeket a kulcsokat a beállítófájlból, vagy ha változtatni akarsz, írd át a tárolt fájlt a NAS-on (File Station).",
    ].join("\n")
  }
}

// The keys whose given value differs from the value stored on the NAS.
export const conflictsOf = (given: ReadonlyMap<string, string>, stored: ReadonlyMap<NasKey, string>) =>
  [...stored].flatMap(([key, value]) => {
    const other = given.get(key)
    return other === undefined || other === value ? [] : [{ key, stored: value, given: other }]
  })
