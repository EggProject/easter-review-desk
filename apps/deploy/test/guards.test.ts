import { expect, it } from "@effect/vitest"
import { isNasKey, nasFields } from "@easter-review-desk/deployment-settings/deployment-settings"
import { hasProjects, isList } from "@easter-review-desk/upgrade-checks/upgrade-checks"

it("recognizes declared NAS fields", () => {
  for (const key of Object.keys(nasFields)) expect(isNasKey(key)).toBe(true)
  expect(isNasKey("")).toBe(false)
  expect(isNasKey("missing")).toBe(false)
  expect(isNasKey("constructor")).toBe(false)
  expect(isNasKey("__proto__")).toBe(false)
})

it("distinguishes decoded project lists, dictionaries and wrappers", () => {
  const entry = { name: "test" }
  expect(isList([])).toBe(true)
  expect(isList([entry])).toBe(true)
  expect(isList({ key: entry })).toBe(false)
  expect(hasProjects([entry])).toBe(false)
  expect(hasProjects({ key: entry })).toBe(false)
  expect(hasProjects({ projects: [entry] })).toBe(true)
  expect(hasProjects({ projects: { key: entry } })).toBe(true)
})
