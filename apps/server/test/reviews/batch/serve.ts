import { runMain } from "../../../src/runtime/run-main.ts"
import { Effect } from "effect"
import { HttpServer } from "effect/http"
import { batchServer } from "./http.ts"
import { inBatchStore } from "./store.ts"

runMain(inBatchStore((folder) => HttpServer.addressFormattedWith((url) =>
  Effect.sync(() => { console.log(JSON.stringify({ url })) }),
).pipe(Effect.andThen(Effect.never), Effect.provide(batchServer(folder)))))
