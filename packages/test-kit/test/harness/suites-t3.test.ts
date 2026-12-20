import { spawnSync } from "node:child_process"
import { png } from "../../browser/app-routes/fixtures.ts"
import * as routes from "../../browser/app-routes/config.ts"
import * as shell from "../../browser/app-shell/config.ts"
import * as palette from "../../browser/command-palette/config.ts"
import * as history from "../../browser/decision-history/config.ts"
import * as panel from "../../browser/decision-panel/config.ts"
import * as inbox from "../../browser/inbox/config.ts"
import { bundleArgs } from "../../browser/inbox/bundle.ts"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"

it.effect("validates the six browser suite inputs before starting a service", () => Effect.sync(() => {
  for (const { suite, decodeSuite } of [routes, shell, palette, history, panel, inbox]) {
    expect(Object.isFrozen(suite)).toBe(true)
    for (const input of [null, [], "{}", { ...suite, typo: true }]) {
      expect(() => decodeSuite(input)).toThrow()
    }
    for (const key of Object.keys(suite)) {
      expect(() => decodeSuite(Object.fromEntries(Object.entries(suite).filter(([name]) => name !== key)))).toThrow()
      expect(() => decodeSuite({ ...suite, [key]: null })).toThrow()
      if (key.endsWith("Evidence")) {
        expect(() => decodeSuite({ ...suite, [key]: "../outside" })).toThrow()
      }
    }
  }
  expect(() => routes.decodeSuite({ ...routes.suite, stableSamples: 0 })).toThrow()
  expect(() => routes.decodeSuite({ ...routes.suite, dragSteps: 1.5 })).toThrow()
  expect(() => shell.decodeSuite({ ...shell.suite, focusTabs: -1 })).toThrow()
  expect(() => shell.decodeSuite({ ...shell.suite, darkScheme: "light" })).toThrow()
  expect(() => panel.decodeSuite({ ...panel.suite, outputDirectory: "node_modules" })).toThrow()
  expect(() => palette.decodeSuite({ ...palette.suite, scope: "process" })).toThrow()
  expect(() => inbox.decodeSuite({ ...inbox.suite, configLoader: "unknown" })).toThrow()
  expect(() => inbox.decodeSuite({ ...inbox.suite, bundlePrefix: "../escape-" })).toThrow()
  expect(shell.decodeSuite({ ...shell.suite, thumbHeightTolerancePx: 0 }).thumbHeightTolerancePx).toBe(0)
}))

it.effect("resolves evidence and constructs the Vite command from isolated suite settings", () => Effect.sync(() => {
  const alternate = routes.decodeSuite({ ...routes.suite, archiveEvidence: "archive-check" })
  expect(routes.evidenceUrl(routes.suite.archiveEvidence).pathname).toMatch(/\/docs\/evidence\/issue-460\/$/)
  expect(routes.evidenceUrl(alternate.archiveEvidence).pathname).toMatch(/\/docs\/evidence\/archive-check\/$/)
  expect(bundleArgs("output", inbox.suite)).toEqual([
    "run", "vite", "build", "--configLoader", "native", "--outDir", "output", "--emptyOutDir",
  ])
  const options = inbox.decodeSuite({ ...inbox.suite, configLoader: "bundle", emptyOutDir: false })
  expect(bundleArgs("output", options)).toEqual(["run", "vite", "build", "--configLoader", "bundle", "--outDir", "output", "--emptyOutDir=false"])
}))

it.effect("requires fixture inputs and overrides inherited picture data in the child", () => Effect.promise(async () => {
  for (const [entry, key, message] of [
    ["decision-panel", "REVIEW_DESK_INTAKE_URL", "REVIEW_DESK_INTAKE_URL is missing"],
    ["inbox", "INBOX_BROWSER_BUNDLE", "INBOX_BROWSER_BUNDLE must point to the inbox suite bundle"],
  ] as const) {
    const env = { ...process.env, [key]: undefined }
    const child = spawnSync("bun", [`browser/${entry}/serve.ts`], { env, encoding: "utf8" })
    expect(child.status).toBe(1)
    expect(child.stderr).toContain(message)
  }
  vi.stubEnv("PICTURES", "invalid inherited value")
  try {
    const bytes = await png(37, 120)
    expect(Buffer.from(bytes).readUInt32BE(16)).toBe(37)
    expect(process.env.PICTURES).toBe("invalid inherited value")
  } finally {
    vi.unstubAllEnvs()
  }
}))
