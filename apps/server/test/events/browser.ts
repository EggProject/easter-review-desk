import { serveEvents } from "@easter-review-desk/test-fixtures/server/events/serve"
import { runMain } from "../../src/runtime/run-main.ts"
import { Effect } from "effect"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openEventHttp } from "./http.ts"

runMain(inBatchStore(() => Effect.flatMap(openEventHttp, serveEvents)))
