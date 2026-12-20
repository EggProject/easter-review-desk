import { runMain } from "./runtime/run-main.ts"
import { Effect } from "effect"
import { runServerCommand } from "./runtime/config.ts"

runMain(runServerCommand(Bun.argv.slice(2), (config) =>
  Effect.promise(() => import("./runtime/serve.ts")).pipe(Effect.flatMap(({ serve }) => serve(config)))))
