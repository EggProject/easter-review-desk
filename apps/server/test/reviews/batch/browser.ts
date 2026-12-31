import { serve } from "@easter-review-desk/test-fixtures/server/serve"
import { runMain } from "../../../src/runtime/run-main.ts"
import { Effect } from "effect"
import { batchServer } from "./http.ts"
import { inBatchStore } from "./store.ts"

runMain(inBatchStore((folder) => serve.pipe(Effect.provide(batchServer(folder)))))
