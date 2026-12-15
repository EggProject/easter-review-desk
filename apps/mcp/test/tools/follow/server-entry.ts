import { Effect, Schema } from "effect"
import { runServer } from "./server.ts"

const [folder, ...ids] = Schema.decodeUnknownSync(
  Schema.TupleWithRest(Schema.Tuple([Schema.NonEmptyString]), [Schema.NonEmptyString]),
)(process.argv.slice(2))

const controller = new AbortController()
process.once("SIGTERM", () => { controller.abort() })
await Effect.runPromise(runServer(folder, ids), { signal: controller.signal }).catch((cause: unknown) => {
  if (!controller.signal.aborted) throw cause
})
