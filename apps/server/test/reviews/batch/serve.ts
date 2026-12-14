import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { HttpServer } from "effect/http"
import { batchServer } from "./http.ts"
import { inBatchStore } from "./store.ts"

BunRuntime.runMain(inBatchStore((folder) => HttpServer.addressFormattedWith((url) =>
  Effect.sync(() => { console.log(JSON.stringify({ url })) }),
).pipe(Effect.andThen(Effect.never), Effect.provide(batchServer(folder)))))
