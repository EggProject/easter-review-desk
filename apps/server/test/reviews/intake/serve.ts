import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { HttpServer } from "effect/http"
import { intakeServer } from "./http.ts"
import { inIntakeStore } from "./store.ts"

BunRuntime.runMain(inIntakeStore(() => HttpServer.addressFormattedWith((url) =>
  Effect.sync(() => { console.log(JSON.stringify({ url })) }),
).pipe(Effect.andThen(Effect.never), Effect.provide(intakeServer))))
