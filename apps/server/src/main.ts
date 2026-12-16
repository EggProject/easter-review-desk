import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { readConfig } from "./runtime/config.ts"
import { serve } from "./runtime/serve.ts"

BunRuntime.runMain(Effect.flatMap(readConfig(Bun.argv.slice(2)), serve))
