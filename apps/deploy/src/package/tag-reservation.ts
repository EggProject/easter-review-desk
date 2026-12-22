import { Effect, Schema } from "effect"
import { capture } from "../process/command.ts"
import { Report } from "../terminal/report.ts"
import { buildLabel, buildLabelName, newBuilder } from "../process/builder.ts"

export class TagReserved extends Schema.TaggedError<TagReserved>()("TagReserved", { volume: Schema.String }) {
  override get message() {
    return `A képcímke foglalt, ellenőrizd a kötetet: ${this.volume}`
  }
}

// The same release tag can be built from two checkouts against one daemon.
// Volume creation reuses an existing volume and preserves its first owner's label.
export function withTagReservation<A, E, R>(tag: string, use: Effect.Effect<A, E, R>) {
  const volume = `rd-nas-${tag}`
  const owns = (owner: string) => capture("docker", [
    "volume", "inspect", "--format", `{{index .Labels "${buildLabelName}"}}`, volume,
  ]).pipe(Effect.map(value => value.trim() === owner))
  const release = (owner: string) => Effect.gen(function* () {
    if (yield* owns(owner)) yield* capture("docker", ["volume", "rm", volume])
  }).pipe(Effect.tapError(() => Report.use(report => report.problem(`A takarítás sikertelen: ${volume} (${owner})`))))
  const acquire = Effect.gen(function* () {
    const owner = newBuilder()
    const reserved = yield* capture("docker", ["volume", "create", "--label", buildLabel(owner), volume]).pipe(
      Effect.andThen(owns(owner)),
      Effect.tapError(() => release(owner).pipe(Effect.ignore)),
    )
    if (!reserved) return yield* new TagReserved({ volume })
    return owner
  })
  return Effect.acquireUseRelease(acquire, () => use, release)
}
