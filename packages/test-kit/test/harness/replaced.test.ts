import { appendFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { SampleService } from "./service.ts"

it.effect("reads the replacement", () => Effect.gen(function* () {
  const orderFile = process.env.HARNESS_ORDER_FILE
  if (orderFile) appendFileSync(orderFile, "replaced\n")
  expect(yield* SampleService).toBe("replacement")
}).pipe(Effect.provide(Layer.succeed(SampleService, "replacement"))))
