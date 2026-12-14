import { expect } from "@effect/vitest"
import { Effect, Result, Schema } from "effect"

export type Decoder = (input: unknown) => Effect.Effect<unknown, Schema.SchemaError>

export const expectDecodeFailure = Effect.fnUntraced(function* (decode: Decoder, input: unknown) {
  const result = yield* Effect.result(decode(input))
  expect(Result.isFailure(result)).toBe(true)
  if (Result.isFailure(result)) {
    expect(Schema.isSchemaError(result.failure)).toBe(true)
  }
})
