import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { snapshotRun } from "../../../../scripts/browser/update-snapshots.ts"
import { config } from "@easter-review-desk/browser-harness/config"

const suite = "browser/chrome-driver/"
const tag = config.goldenReaderTag
const environments = [{ CI: "true" }, { REVIEW_DESK_VERIFIED_INSTALL: "linux/arm64" }, { REVIEW_DESK_VERIFIED_INSTALL: "" }]
const writing = [
  [["--update-snapshots=all"], "all"], [["--update-snapshots=changed"], "changed"],
  [["--update-snapshots=missing"], "missing"], [["--update-snapshots=default"], "default"],
  [["--update-snapshots", "all"], "all"], [["--update-snapshots"], "changed"],
  [["--update-snapshots", "--headed"], "changed"], [["-u"], "changed"], [["-u", "missing"], "missing"],
  [["-uall"], "all"], [["-xu"], "changed"], [["-xuall"], "all"], [["-u", "-x"], "changed"],
  [["--update-snapshots=all", "--update-snapshots=none"], "all"],
] as const

it.effect("leaves runs without a writing update mode unchanged, also under CI", () => Effect.sync(() => {
  for (const env of [{}, { CI: "false" }, ...environments]) {
    for (const flags of [[], ["--update-snapshots=none"], ["--update-snapshots", "none"], ["-u", "none"], ["-unone"],
      ["--grep-invert", "x"], ["-G", "x", "-x"], ["--", "-u"], ["--grep", "-u"], ["--workers", "-u"], ["-g-u"], ["-j", "-u"]]) {
      const args = [suite, ...flags]
      expect(snapshotRun(args, env)).toEqual({ args, updating: false })
    }
  }
}))

it.effect("refuses every writing mode and the -u alias under CI or the verified install", () => Effect.sync(() => {
  for (const env of environments) {
    for (const [flags, mode] of writing) {
      expect(() => snapshotRun([suite, ...flags], env)).toThrow(`Snapshot updates are refused under CI: --update-snapshots=${mode}`)
    }
  }
}))

it.effect("keeps the golden reading specs out of a local update run", () => Effect.sync(() => {
  for (const env of [{}, { CI: "false" }]) {
    for (const [flags] of writing.filter(([flags]) => flags.at(-1) !== "--update-snapshots=none")) {
      const args = [suite, ...flags]
      expect(snapshotRun(args, env)).toEqual({ args: ["--grep-invert", tag, ...args], updating: true })
    }
    const last = [suite, "--update-snapshots=all", "--update-snapshots=none"]
    expect(snapshotRun(last, env)).toEqual({ args: last, updating: false })
  }
}))

it.effect("rejects unknown modes and a second --grep-invert in an update run", () => Effect.sync(() => {
  for (const mode of ["", "ALL", "true", "browser/inbox/"]) {
    expect(() => snapshotRun([suite, `--update-snapshots=${mode}`], {})).toThrow(`Unknown --update-snapshots mode: ${mode}`)
  }
  expect(() => snapshotRun(["-u", suite], {})).toThrow(`Unknown --update-snapshots mode: ${suite}`)
  for (const flags of [["--grep-invert", "slow"], ["--grep-invert=slow"], ["-G", "slow"], ["-Gslow"]]) {
    expect(() => snapshotRun([suite, "-u", ...flags], {})).toThrow(`An update run sets --grep-invert ${tag} itself`)
  }
}))
