import { serve } from "@easter-review-desk/test-fixtures/server/serve"
import { runMain } from "../../../src/runtime/run-main.ts"
import { Effect } from "effect"
import { intakeServer } from "./http.ts"
import { inIntakeStore } from "./store.ts"

runMain(inIntakeStore(() => serve.pipe(Effect.provide(intakeServer))))
