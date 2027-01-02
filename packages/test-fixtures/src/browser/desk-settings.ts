import { Schema } from "effect"

const DeskSettings = Schema.Struct({
  popup: Schema.Struct({
    sideOffset: Schema.Number,
    alignOffset: Schema.Number,
  }),
  select: Schema.Struct({ alignItemWithTrigger: Schema.Boolean }),
  inbox: Schema.Struct({ firstPct: Schema.Number, minPct: Schema.Number }),
  wideQuery: Schema.NonEmptyString,
})
export type DeskSettings = typeof DeskSettings.Type

export async function deskSettings(root: HTMLElement): Promise<DeskSettings> {
  const response = await fetch(new URL("/review-settings.json", root.ownerDocument.baseURI))
  if (!response.ok) throw new Error("Cannot load the desk comparison settings")
  return Schema.decodeUnknownSync(DeskSettings)(await response.json())
}
