import { afterEach, expect, it } from "@effect/vitest"
import { vi } from "vitest"
import {
  decodeConfig, exact, isIdentifier, isLiteralException, isMode, isModes, isRelativePath, isText, isTheme, isThemeFile,
  record,
} from "@easter-review-desk/theme-registry/config"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"

const theme = { id: "klasszikus", label: "Klasszikus", modes: ["light", "dark"], file: "src/themes/klasszikus.css" }
const second = { id: "eggproject", label: "EggProject", modes: ["light", "dark"], file: "src/themes/eggproject/theme.css" }
const exception = { path: "apps/web/src/components/review/image/image-views.tsx", literal: "bg-white", reason: "difference blend" }
const valid = {
  default: "klasszikus", storageKey: "review-desk-theme", modeStorageKey: "review-desk-mode",
  preferenceRevisionKey: "review-desk-preference-revision", themes: [theme], literalGate: { exceptions: [] },
}
const absent = [undefined, null, 0, true, [], {}]

it("recognizes records, identifiers, text and modes", () => {
  expect(record({})).toBe(true)
  for (const value of [undefined, null, 1, "x", []]) expect(record(value)).toBe(false)
  expect(exact({})).toBe(true)
  expect(exact({ a: 1, b: undefined }, "a", "b")).toBe(true)
  for (const value of [undefined, null, 1, "x", [], ["a"], { a: 1 }, { b: 1, c: 1 }, { a: 1, b: 1, c: 1 }]) {
    expect(exact(value, "a", "b")).toBe(false)
  }
  for (const value of ["klasszikus", "egg-project", "a1", "a"]) expect(isIdentifier(value)).toBe(true)
  for (const value of [...absent, "", "Klasszikus", "1a", "-a", "a-", "a--b", "a_b", "a b"]) expect(isIdentifier(value)).toBe(false)
  for (const value of ["Klasszikus", "a b"]) expect(isText(value)).toBe(true)
  for (const value of [...absent, "", " a", "a "]) expect(isText(value)).toBe(false)
  for (const value of ["light", "dark"]) expect(isMode(value)).toBe(true)
  for (const value of [...absent, "auto", "system", "Light"]) expect(isMode(value)).toBe(false)
  for (const value of [["light", "dark"], ["dark", "light"]]) expect(isModes(value)).toBe(true)
  for (const value of [
    ...absent, ["light"], ["dark"], ["light", "light"], ["dark", "dark"], ["light", "dark", "light"],
    ["auto", "dark"], ["light", 1], Array(2), "light",
  ]) expect(isModes(value)).toBe(false)
})

it("accepts relative paths and theme style sheets only", () => {
  for (const value of ["src/themes/a.css", "apps/web/src/x.tsx", "a", ".gitignore"]) expect(isRelativePath(value)).toBe(true)
  for (const value of [...absent, "", "/abs.css", "a//b", "a/./b", "a/../b", "..", "a/b/", "a b"]) {
    expect(isRelativePath(value)).toBe(false)
  }
  for (const value of ["src/themes/a.css", "src/themes/eggproject/theme.css"]) expect(isThemeFile(value)).toBe(true)
  for (const value of [...absent, "src/themes/.css", "src/themes/a.scss", "src/a.css", "themes/a.css", "src/themes/../a.css"]) {
    expect(isThemeFile(value)).toBe(false)
  }
})

it("checks every theme and exception field", () => {
  expect(isTheme(theme)).toBe(true)
  expect(isTheme({ ...theme, modes: ["dark"] })).toBe(false)
  expect(isLiteralException(exception)).toBe(true)
  for (const value of absent) {
    expect(isTheme(value)).toBe(false)
    expect(isLiteralException(value)).toBe(false)
  }
  expect(isTheme({ ...theme, extra: 1 })).toBe(false)
  expect(isLiteralException({ ...exception, extra: 1 })).toBe(false)
  for (const key of Object.keys(theme)) {
    const partial: Record<string, unknown> = { ...theme }
    Reflect.deleteProperty(partial, key)
    expect(isTheme(partial)).toBe(false)
    for (const value of [undefined, null, 1, "", []]) expect(isTheme({ ...theme, [key]: value })).toBe(false)
  }
  for (const key of Object.keys(exception)) {
    const partial: Record<string, unknown> = { ...exception }
    Reflect.deleteProperty(partial, key)
    expect(isLiteralException(partial)).toBe(false)
    for (const value of [undefined, null, 1, "", " x"]) expect(isLiteralException({ ...exception, [key]: value })).toBe(false)
  }
  expect(isLiteralException({ ...exception, path: "../outside.ts" })).toBe(false)
})

it("decodes the committed registry with a registered default and freezes it", () => {
  expect(themeConfig.default).toBe("eggproject")
  expect(themeConfig.themes.map(({ id }) => id)).toContain(themeConfig.default)
  expect(isIdentifier(themeConfig.storageKey)).toBe(true)
  expect(isIdentifier(themeConfig.modeStorageKey)).toBe(true)
  expect(isIdentifier(themeConfig.preferenceRevisionKey)).toBe(true)
  const decoded = decodeConfig({ ...valid, themes: [theme, second], default: "eggproject", literalGate: { exceptions: [exception] } })
  expect(decoded).toEqual({ ...valid, themes: [theme, second], default: "eggproject", literalGate: { exceptions: [exception] } })
  for (const part of [decoded, decoded.themes, decoded.literalGate, decoded.literalGate.exceptions,
    ...decoded.themes, ...decoded.themes.map(({ modes }) => modes), ...decoded.literalGate.exceptions]) {
    expect(Object.isFrozen(part)).toBe(true)
  }
})

it("rejects missing, extra and invalid fields, duplicates and an unregistered default", () => {
  const reject = (input: unknown) => { expect(() => decodeConfig(input)).toThrow() }
  for (const value of absent) reject(value)
  reject({ ...valid, extra: true })
  for (const key of Object.keys(valid)) {
    const partial: Record<string, unknown> = { ...valid }
    Reflect.deleteProperty(partial, key)
    reject(partial)
    reject({ ...valid, [key]: null })
  }
  for (const patch of [
    { themes: [{ ...theme, modes: ["light"] }] }, { themes: [{ ...theme, modes: ["dark"] }] },
    { themes: [] }, { themes: {} }, { themes: [{ ...theme, id: "Bad" }] }, { themes: [theme, theme] },
    { themes: [theme, { ...second, id: theme.id }] }, { themes: [theme, { ...second, file: theme.file }] },
    { default: "eggproject" }, { default: "" }, { storageKey: "" }, { storageKey: "Review Desk" }, { storageKey: 1 },
    { modeStorageKey: "" }, { modeStorageKey: "Review Desk" }, { modeStorageKey: 1 }, { modeStorageKey: valid.storageKey },
    { preferenceRevisionKey: "" }, { preferenceRevisionKey: "Review Desk" }, { preferenceRevisionKey: 1 },
    { preferenceRevisionKey: valid.storageKey }, { preferenceRevisionKey: valid.modeStorageKey },
    { literalGate: {} }, { literalGate: { exceptions: [], extra: 1 } }, { literalGate: { exceptions: {} } },
    { literalGate: { exceptions: [{ ...exception, reason: "" }] } },
  ]) reject({ ...valid, ...patch })
})

afterEach(() => {
  vi.doUnmock("@easter-review-desk/theme-registry/config.json")
  vi.resetModules()
})

it("reads the registry from config.json", async () => {
  vi.resetModules()
  vi.doMock("@easter-review-desk/theme-registry/config.json", () => ({ default: { ...valid, themes: [theme, second], default: "klasszikus", storageKey: "probe-key" } }))
  const { themeConfig: alternate } = await import("@easter-review-desk/theme-registry/theme-registry")
  expect(alternate.default).toBe("klasszikus")
  expect(alternate.storageKey).toBe("probe-key")
  expect(alternate.themes.map(({ id }) => id)).toEqual(["klasszikus", "eggproject"])
})

it("fails at load time when config.json is invalid", async () => {
  vi.resetModules()
  vi.doMock("@easter-review-desk/theme-registry/config.json", () => ({ default: { ...valid, default: "missing" } }))
  await expect(import("@easter-review-desk/theme-registry/theme-registry")).rejects.toThrow("The default theme is not registered")
})
