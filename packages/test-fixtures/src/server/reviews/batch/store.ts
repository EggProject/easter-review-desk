import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { Effect } from "effect"

export const withFreshFolder = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.flatMap(tempFolder, use))
