import { BunRuntime } from "@effect/platform-bun"
import { Effect, Schema } from "effect"
import { withTaskServer } from "./server.ts"

const [folder, fixtureId] = Schema.decodeUnknownSync(
  Schema.Tuple([Schema.NonEmptyString, Schema.optionalKey(Schema.NonEmptyString)]),
)(process.argv.slice(2))

BunRuntime.runMain(withTaskServer(folder, fixtureId, (origin) => Effect.sync(() => {
  console.log(origin)
}).pipe(Effect.andThen(Effect.never))))
