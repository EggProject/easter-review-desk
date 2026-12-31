import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"

it.effect("uses the same language codes for the catalogues and saved preferences", () =>
  Effect.sync(() => {
    expect(Language.literals).toStrictEqual(["hu", "en"])
    for (const language of Language.literals) {
      expect(Schema.decodeUnknownSync(Language)(language)).toBe(language)
    }
    for (const invalid of ["", "de", "HU", "en-US", " hu", "en ", null, undefined, 0, true, {}, ["en"]]) {
      expect(Schema.is(Language)(invalid)).toBe(false)
    }
  }))
