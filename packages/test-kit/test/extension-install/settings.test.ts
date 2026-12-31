import { config as shared } from "@easter-review-desk/browser-harness/config"
import raw from "@easter-review-desk/browser-harness/config/extension-install.json" with { type: "json" }
import { homedir } from "node:os"
import { resolve } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { resolveConfig } from "@easter-review-desk/browser-harness/browser/extension-install/cli/config"
import { decodeInstallation, installation } from "@easter-review-desk/browser-harness/browser/extension-install/settings"

it.effect("resolves installation paths independently of working directory and preserves explicit overrides", () => Effect.sync(() => {
  const kit = resolve(import.meta.dirname, "../..")
  const { paths } = installation
  expect(resolveConfig({})).toEqual({
    chrome: resolve(homedir(), paths.chrome),
    cuaDriver: resolve(homedir(), paths.cuaDriver),
    build: resolve(kit, "../../apps/extension", shared.extensionBuild),
    fixtures: resolve(kit, paths.fixtures),
    evidence: undefined,
  })
  expect(resolveConfig({
    REVIEW_DESK_CHROME_FOR_TESTING: "/chrome",
    REVIEW_DESK_CUA_DRIVER: "/driver",
    REVIEW_DESK_EXTENSION_BUILD: "other",
    REVIEW_DESK_INSTALL_EVIDENCE: "/shots",
  })).toEqual({ chrome: "/chrome", cuaDriver: "/driver", build: "other", evidence: "/shots", fixtures: resolve(kit, paths.fixtures) })
}))

it.effect("requires a closed immutable installation configuration", () => Effect.sync(() => {
  const invalid = (input: unknown) => { expect(() => decodeInstallation(input)).toThrow() }
  invalid({})
  invalid({ ...raw, installation, typo: true })
  invalid({ ...raw, installation: { ...installation, typo: true } })
  expect(Object.isFrozen(installation)).toBe(true)
  for (const [section, values] of Object.entries(installation)) {
    expect(Object.isFrozen(values)).toBe(true)
    const reject = (value: unknown) => { invalid({ ...raw, installation: { ...installation, [section]: value } }) }
    reject(undefined)
    reject({ ...values, typo: true })
    for (const key of Object.keys(values)) {
      reject(Object.fromEntries(Object.entries(values).filter(([name]) => name !== key)))
      reject({ ...values, [key]: null })
    }
  }
  const { paths, waits, chrome, linux, driver, profile } = installation
  for (const change of [
    { paths: { ...paths, chrome: "../escape" } },
    { paths: { ...paths, fixtures: "/absolute.ts" } },
    { waits: { ...waits, reportTimeoutMs: 2 ** 31 } },
    { chrome: { ...chrome, width: 0 } },
    { profile: { ...profile, maxRetries: 2, retryDelayMs: 2 ** 30 } },
    { profile: { ...profile, prefix: ".." } },
    { profile: { ...profile, preferences: profile.securePreferences } },
    { driver: { ...driver, maxElements: 0 } },
    { driver: { ...driver, swift: "other" } },
    { driver: { ...driver, maxImageDimension: Math.max(chrome.width, chrome.height) - 1 } },
    { linux: { ...linux, commandFlag: "-m" } },
    { linux: { ...linux, desktop: -1 } },
    { linux: { ...linux, nameLine: 0.5 } },
  ]) invalid({ ...raw, installation: { ...installation, ...change } })
  const zero = decodeInstallation({ ...raw, installation: {
    ...installation,
    driver: { ...driver, maxImageDimension: 0, includeScreenshot: false, layer: 0 },
    profile: { ...profile, maxRetries: 0, retryDelayMs: 0 },
  } })
  expect(zero.driver).toMatchObject({ maxImageDimension: 0, includeScreenshot: false, layer: 0 })
  expect(zero.profile).toMatchObject({ maxRetries: 0, retryDelayMs: 0 })
}))
