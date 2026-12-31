import { expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { ThemeMode } from "@easter-review-desk/http-contract/preferences/preferences"
import { resolvePreference } from "@easter-review-desk/http-contract/preferences/resolve"

it("uses the first valid choice from the server, cache and default in that order", () => {
  const mode = Schema.is(ThemeMode)
  for (const [server, cached, expected] of [
    ["dark", "light", "dark"],
    ["light", undefined, "light"],
    ["system", "dark", "system"],
    [null, "dark", "dark"],
    [null, undefined, "system"],
    [null, "auto", "system"],
    [null, "", "system"],
    [undefined, "light", "light"],
    [undefined, "auto", "system"],
    [false, "dark", "dark"],
    ["invalid", "light", "light"],
  ]) expect(resolvePreference(server, cached, mode, "system")).toBe(expected)

  const registered = Schema.is(Schema.Literals(["eggproject", "klasszikus"]))
  expect(resolvePreference(undefined, "removed", registered, "eggproject")).toBe("eggproject")
})
