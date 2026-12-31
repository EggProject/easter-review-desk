import { serve } from "@easter-review-desk/test-fixtures/server/serve"
import { runMain } from "../../../src/runtime/run-main.ts"
import { Effect } from "effect"
import { marksServer } from "./http.ts"
import { inMarkStore } from "./store.ts"

runMain(inMarkStore((folder) => serve.pipe(Effect.provide(marksServer(folder)))))
