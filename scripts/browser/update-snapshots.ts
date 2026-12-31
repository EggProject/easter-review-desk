import { Schema } from "effect"
import { config } from "@easter-review-desk/browser-harness/config"

// Playwright declares `-u, --update-snapshots [mode]` with these choices and the preset "changed":
// https://playwright.dev/docs/test-cli and https://playwright.dev/docs/api/class-testconfig#test-config-update-snapshots
const isMode = Schema.is(Schema.Literals(["all", "changed", "missing", "none", "default"]))

// The options of `playwright test` that take a value, by short name. Commander reads the rest of a short cluster
// or the next argument as that value: https://github.com/tj/commander.js/blob/HEAD/docs/options-in-depth.md
// Another long option that takes a value is read as a flag, so a following -u is refused rather than missed.
const valueFlags = new Set(["c", "g", "G", "j"])
const longNames = new Map([["--update-snapshots", "u"], ["--config", "c"], ["--grep", "g"], ["--grep-invert", "G"], ["--workers", "j"]])

interface Flag {
  readonly name: "u" | "G"
  readonly value: string | undefined
}

function flags(args: readonly string[]): Flag[] {
  const found: Flag[] = []
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] ?? ""
    if (arg === "--") break
    // An optional option-argument is not greedy and ignores an argument starting with a dash.
    const optional = (): string | undefined => {
      const next = args[index + 1]
      if (next === undefined || next.startsWith("-")) return undefined
      index++
      return next
    }
    if (arg.startsWith("--")) {
      const separator = arg.indexOf("=")
      const name = separator < 0 ? arg : arg.slice(0, separator)
      const value = separator < 0 ? undefined : arg.slice(separator + 1)
      const short = longNames.get(name)
      if (short === "u") found.push({ name: short, value: value ?? optional() })
      else if (short !== undefined) {
        if (short === "G") found.push({ name: short, value })
        if (value === undefined) index++
      }
      continue
    }
    if (!arg.startsWith("-")) continue
    for (let at = 1; at < arg.length; at++) {
      const name = arg[at] ?? ""
      const rest = arg.slice(at + 1)
      if (name === "u") {
        found.push({ name, value: rest === "" ? optional() : rest })
        break
      }
      if (valueFlags.has(name)) {
        if (name === "G") found.push({ name, value: rest })
        if (rest === "") index++
        break
      }
    }
  }
  return found
}

export interface SnapshotRun {
  readonly args: readonly string[]
  readonly updating: boolean
}

/** Refuses snapshot writes under CI and keeps the golden reading specs out of an update run. */
export function snapshotRun(args: readonly string[], env: Readonly<Record<string, string | undefined>>): SnapshotRun {
  const found = flags(args)
  const values = found.flatMap(({ name, value }) => name === "u" ? [value ?? "changed"] : [])
  const unknown = values.find((value) => !isMode(value))
  if (unknown !== undefined) throw new Error(`Unknown --update-snapshots mode: ${unknown}`)
  const writing = values.find((value) => value !== "none")
  if (writing !== undefined && (env.CI === "true" || env.REVIEW_DESK_VERIFIED_INSTALL !== undefined)) {
    throw new Error(`Snapshot updates are refused under CI: --update-snapshots=${writing}`)
  }
  const last = values.at(-1)
  if (last === undefined || last === "none") return { args, updating: false }
  if (found.some(({ name }) => name === "G")) {
    throw new Error(`An update run sets --grep-invert ${config.goldenReaderTag} itself`)
  }
  return { args: ["--grep-invert", config.goldenReaderTag, ...args], updating: true }
}
