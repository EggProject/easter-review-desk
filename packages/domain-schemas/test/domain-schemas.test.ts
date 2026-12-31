import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"

it.effect("only accepts the two wire languages", () => Effect.sync(() => {
  const valid = Schema.is(Language)
  for (const language of ["hu", "en"]) expect(valid(language)).toBe(true)
  for (const input of ["", "DE", "en-GB", 3, { language: 3 }, null, undefined]) expect(valid(input)).toBe(false)
}))
