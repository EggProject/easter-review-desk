import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { runServerCommand } from "./runtime/config.ts"

BunRuntime.runMain(runServerCommand(Bun.argv.slice(2), (config) =>
  Effect.promise(() => import("./runtime/serve.ts")).pipe(Effect.flatMap(({ serve }) => serve(config)))))
