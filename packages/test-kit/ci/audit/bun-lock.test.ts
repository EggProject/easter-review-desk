// Which packages of a lockfile of Bun the command bun audit does not ask the registry about.
import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { isBunPackages, unjudgedPackages } from "../../../../.github/scripts/audit/bun-lock.ts"

const lockFileOf = (...places: readonly string[]) =>
  `{\n  "packages": {\n${places.map((place, index) => `    "package-${String(index)}": [${JSON.stringify(place)}, "", {}, ""],\n`).join("")}  },\n}\n`

it("tells the packages of a lockfile from other values", () => {
  for (const value of [{}, { tool: ["tool@1.0.0"] }, { tool: ["tool@1.0.0", "", {}, ""] }]) expect(isBunPackages(value)).toBe(true)
  for (const value of [null, undefined, 1, "text", [], { tool: "tool@1.0.0" }, { tool: [] }, { tool: [1] }, { tool: {} }]) {
    expect(isBunPackages(value), JSON.stringify(value)).toBe(false)
  }
})

it.each(["tool@1.0.0", "@scope/tool@1.0.0", "tool@1.0.0-beta.1", "tool@1.0.0+build.1", "tool@workspace:packages/tool", "@scope/tool@workspace:tool"])(
  "the package %s is one that the registry or the repository itself has", (place) => {
    expect(unjudgedPackages(lockFileOf(place))).toEqual([])
  })

it.each([
  "tool@github:owner/tool#abc1234", "tool@git+ssh://host/owner/tool.git#abc1234", "tool@https://host.invalid/tool-1.0.0.tgz", "tool@file:../tool",
  "tool@link:tool", "tool@tool-1.0.0.tgz", "tool@1.0", "tool@1.0.0 extra", "@scope/tool@root:", "1.0.0", "",
])("the package %s comes from another place", (place) => {
  expect(unjudgedPackages(lockFileOf("first@1.0.0", place, "last@workspace:last"))).toEqual([place])
})

it("reads the commas that Bun writes after a last entry, and leaves a text as it is", () => {
  const place = "tool@,}\\\",]"
  expect(unjudgedPackages(lockFileOf(place))).toEqual([place])
})

it.each(["", "{", "null", "[]", "{}", '{"packages":[]}', '{"packages":{"tool":"tool@1.0.0"}}', '{"packages":{"tool":[]}}', '// note\n{"packages":{}}'])(
  "the text %s is no lockfile that the check can read", (text) => {
    expect(() => unjudgedPackages(text)).toThrow()
  })

it("the registry or the repository has every package of our lockfile", () => {
  expect(unjudgedPackages(readFileSync(new URL("../../../../bun.lock", import.meta.url), "utf8"))).toEqual([])
})
