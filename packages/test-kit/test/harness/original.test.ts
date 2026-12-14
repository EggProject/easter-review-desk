import { appendFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SampleService } from "./service.ts"

it.effect("reads the original", () => Effect.gen(function* () {
  const orderFile = process.env.HARNESS_ORDER_FILE
  if (orderFile) appendFileSync(orderFile, "original\n")
  expect(yield* SampleService).toBe("original")
}))
