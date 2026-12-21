import { Cause, Effect, Exit } from "effect"
import { withSubmissionServer } from "./server.ts"

const [, , folder, mode] = process.argv
if (!folder || (mode !== "seed" && mode !== "restart")) throw new Error("Expected a store folder and startup mode")

const controller = new AbortController()
process.once("SIGTERM", () => { controller.abort() })
const exit = await Effect.runPromiseExit(
  withSubmissionServer(folder, mode === "seed" ? "unassigned" : undefined, (url) =>
    Effect.sync(() => { console.log(JSON.stringify({ url })) }).pipe(Effect.andThen(Effect.never))),
  { signal: controller.signal },
)
if (!controller.signal.aborted && Exit.isFailure(exit)) throw new Error(Cause.pretty(exit.cause))
