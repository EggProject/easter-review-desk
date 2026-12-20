import { runMain } from "../../../src/runtime/run-main.ts"
import { Effect } from "effect"
import { HttpServer } from "effect/http"
import { marksServer } from "./http.ts"
import { inMarkStore } from "./store.ts"

runMain(inMarkStore((folder) => HttpServer.addressFormattedWith((url) =>
  Effect.sync(() => { console.log(JSON.stringify({ url })) }),
).pipe(Effect.andThen(Effect.never), Effect.provide(marksServer(folder)))))
