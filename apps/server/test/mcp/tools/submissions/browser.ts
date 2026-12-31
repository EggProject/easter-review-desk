import { submissionServerOptions } from "@easter-review-desk/test-fixtures/server/mcp/tools/submissions/serve"
import { announce } from "@easter-review-desk/test-fixtures/server/serve"
import { Cause, Effect, Exit } from "effect"
import { withSubmissionServer } from "./server.ts"

const { folder, seed } = submissionServerOptions(process.argv.slice(2))

const controller = new AbortController()
process.once("SIGTERM", () => { controller.abort() })
const exit = await Effect.runPromiseExit(
  withSubmissionServer(folder, seed ? "unassigned" : undefined, (url) =>
    announce({ url })),
  { signal: controller.signal },
)
if (!controller.signal.aborted && Exit.isFailure(exit)) throw new Error(Cause.pretty(exit.cause))
