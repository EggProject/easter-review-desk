import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { main } from "../../../../_github/scripts/check/run.ts"

it.effect("rejects an empty or unknown check name", () =>
  Effect.sync(() => {
    expect(main([])).toBe(2)
    expect(main(["unknown"])).toBe(2)
  }))
