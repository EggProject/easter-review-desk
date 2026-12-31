import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { config } from "@easter-review-desk/browser-harness/config"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

it.effect("validates every live and submissions suite setting before launch", () => Effect.promise(async () => {
  const marks = await import("../../browser/live-page-marks/config.ts")
  const submit = await import("../../browser/live-page-submit/config.ts")
  const submissions = await import("../../browser/submissions/config.ts")
  const tools = await import("../../browser/submission-tools/config.ts")
  for (const { suite, decodeSettings } of [marks, submit, submissions, tools]) {
    expect(Object.isFrozen(suite)).toBe(true)
    expect(() => decodeSettings(null)).toThrow()
    expect(() => decodeSettings({ ...suite, typo: true })).toThrow()
    for (const key of Object.keys(suite)) {
      expect(() => decodeSettings(Object.fromEntries(Object.entries(suite).filter(([name]) => name !== key)))).toThrow()
      for (const invalid of [{}, -1, 2 ** 31]) {
        expect(() => decodeSettings({ ...suite, [key]: invalid })).toThrow()
      }
    }
  }
  for (const invalid of [
    { scale: 2 }, { width: marks.suite.panelWidth }, { markDigits: 101 }, { headerDigits: 0 },
  ]) expect(() => marks.decodeSettings({ ...marks.suite, ...invalid })).toThrow()
  expect(marks.decodeSettings({ ...marks.suite, markDigits: 0 }).markDigits).toBe(0)
  expect(submit.decodeSettings({ ...submit.suite, profileRetries: 0, servicePort: 65535 }).profileRetries).toBe(0)
  expect(submit.decodeSettings({ ...submit.suite, servicePort: 65535 }).servicePort).toBe(65535)
  expect(() => submit.decodeSettings({ ...submit.suite, servicePort: 65536 })).toThrow()
  for (const maxErrorPx of [0, 1.01, NaN]) expect(() => submissions.decodeSettings({ ...submissions.suite, maxErrorPx })).toThrow()
}))

it.effect("keeps the redirect decoy independent of a fixed fixture port", () => Effect.gen(function* () {
  const folder = yield* tempFolder
  yield* Effect.promise(() => writeFile(join(folder, "index.html"), "desk"))
  const { startCountedServer } = yield* Effect.promise(() => import("../../browser/live-page-submit/counted-server.ts"))
  const desk = yield* Effect.acquireRelease(Effect.promise(() => startCountedServer(folder)),
    (running) => Effect.promise(() => running.close()))
  const port = Number(new URL(desk.url).port)
  vi.resetModules()
  vi.doMock("@easter-review-desk/browser-harness/config/shared.json", () => ({
    default: { ...config, fixtures: { ...config.fixtures, port } },
  }))
  yield* Effect.addFinalizer(() => Effect.sync(() => {
    vi.doUnmock("@easter-review-desk/browser-harness/config/shared.json")
    vi.resetModules()
  }))
  const alternate = yield* Effect.promise(() => import("../../browser/live-page-submit/counted-server.ts"))
  const settings = yield* Effect.promise(() => import("../../browser/live-page-submit/config.ts"))
  expect(() => settings.decodeSettings({ ...settings.suite, decoyPort: port })).toThrow()
  const decoy = yield* Effect.acquireRelease(
    Effect.promise(() => alternate.startCountedServer(folder, undefined, settings.suite.decoyPort)),
    (running) => Effect.promise(() => running.close()))
  expect(desk.url).not.toBe(decoy.url)
  expect(yield* Effect.promise(async () => (await fetch(desk.url + "/index.html?draft=one")).text())).toBe("desk")
  expect(desk.requests).toEqual([{ method: "GET", path: "/index.html" }])
  expect(decoy.requests).toEqual([])
}))

it.effect("constructs one encoded assignment segment and preserves missing IDs", () => Effect.promise(async () => {
  const { assignmentUrl } = await import("../../browser/submissions/assignment.ts")
  expect(assignmentUrl("", "a/b ?#%")).toBe("/api/submissions/a%2Fb%20%3F%23%25/assignment")
  expect(assignmentUrl("", "missing")).toBe("/api/submissions/missing/assignment")
}))

it.effect("uses alternate screen settings for the viewport and evidence destination", () => Effect.gen(function* () {
  const original = yield* Effect.promise(() => import("../../config/submissions.json"))
  vi.resetModules()
  vi.doMock("../../config/submissions.json", () => ({
    default: { ...original.default, width: 1213, height: 1011, evidenceIssue: 470, ageMinutes: 59 },
  }))
  yield* Effect.addFinalizer(() => Effect.sync(() => {
    vi.doUnmock("../../config/submissions.json")
    vi.resetModules()
  }))
  const screen = yield* Effect.promise(() => import("../../browser/submissions/config.ts"))
  expect(screen.viewport).toEqual({ width: 1213, height: 1011 })
  expect(screen.evidenceUrl.pathname.endsWith("/docs/evidence/issue-470/")).toBe(true)
  for (const invalid of [{ ageMinutes: 60 }, { ageMinutes: 0 }, { screenBase: "/../" }]) {
    expect(() => screen.decodeSettings({ ...screen.suite, ...invalid })).toThrow()
  }
}))
