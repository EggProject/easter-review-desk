import { isIPv4 } from "node:net"
import { posix } from "node:path"
import { Schema } from "effect"
import settings from "../config/shared.json" with { type: "json" }

const positiveInt = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const directory = Schema.String.check(Schema.isPattern(/^[\w-](?:[\w.-]*[\w-])?$/))
const configSchema = Schema.Struct({
  vitestWorkers: positiveInt.check(Schema.isGreaterThan(1)),
  profileRetries: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThanOrEqualTo(0)),
  display: Schema.Struct({
    executable: Schema.String.check(Schema.isPattern(/^(?:\/(?:[\w-]+\/)+)?Xvfb$/)),
    geometry: Schema.String.check(Schema.isPattern(/^[1-9]\d*x[1-9]\d*x[1-9]\d*$/)),
  }),
  rendering: Schema.Struct({
    browserName: Schema.Literal("chromium"),
    headless: Schema.Literal(false),
    locale: Schema.String.check(Schema.makeFilter((value) => {
      try { return Intl.DateTimeFormat.supportedLocalesOf([value]).length === 1 }
      catch { return false }
    })),
    timezoneId: Schema.String.check(Schema.makeFilter((timeZone) => {
      try { new Intl.DateTimeFormat(undefined, { timeZone }).resolvedOptions(); return true }
      catch { return false }
    })),
    animations: Schema.Literal("disabled"),
    scale: Schema.Literal("device"),
    cssScale: Schema.Literal("css"),
    threshold: Schema.Literal(0),
    maxDiffPixels: Schema.Literal(0),
    colorScheme: Schema.Literals(["light", "dark"]),
  }),
  extensionBuild: Schema.String.check(Schema.isPattern(/^\.?[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/)),
  scenarios: Schema.Struct({
    coordinateDigits: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
    seekDigits: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
    interactionSteps: positiveInt,
    desktopWidth: positiveInt,
    desktopHeight: positiveInt,
    tallHeight: positiveInt,
    dragSteps: positiveInt,
  }),
  caret: Schema.Literals(["hide", "initial"]),
  // A Playwright tag, used as a --grep-invert pattern, so it holds no regular expression syntax.
  goldenReaderTag: Schema.String.check(Schema.isPattern(/^@[a-z][a-z\d-]*$/)),
  // The theme id that the look-pinning suites select. The theme registry decides at runtime whether it exists.
  pinnedTheme: Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)),
  preferencesEvidence: Schema.String.check(Schema.isPattern(/^issue-[1-9]\d*$/)),
  playwright: Schema.Struct({
    testDir: Schema.String.check(Schema.isPattern(/^\.\/[\w-](?:[\w.-]*[\w-])?(?:\/[\w-](?:[\w.-]*[\w-])?)*$/)),
    outputDirectoryName: directory,
    snapshotPathTemplate: Schema.String.check(Schema.isPattern(/^(?:[\w-](?:[\w.-]*[\w-])?\/)+\{testFileDir\}\/\{arg\}\{ext\}$/)),
    // The controller verifies one attempt per test.
    retries: Schema.Literal(0),
    workers: Schema.optionalKey(positiveInt),
    reporter: Schema.Literals(["list", "line", "dot"]),
    // A missing golden fails instead of being written. Only an explicit --update-snapshots run writes.
    updateSnapshots: Schema.Literal("none"),
  }),
  browser: Schema.Struct({
    reducedMotion: Schema.Literals(["reduce", "no-preference"]),
    viewport: Schema.Struct({ width: positiveInt, height: positiveInt }),
    deviceScaleFactor: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
  }),
  fixtures: Schema.Struct({
    scheme: Schema.Literal("http"),
    host: Schema.String.check(Schema.makeFilter((host) =>
      isIPv4(host) && host.startsWith("127.") || "Expected an IPv4 loopback address")),
    assetPort: Schema.Literal(0),
    port: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 65535 })),
  }),
  stdio: Schema.Struct({
    killSignal: Schema.Literals(["SIGKILL", "SIGTERM"]),
    runner: Schema.String.check(Schema.makeFilter((runner) =>
      runner === "bun" || (runner.endsWith("/bun") && posix.isAbsolute(runner)
        && posix.normalize(runner) === runner && !runner.includes("\0"))
        || "Expected bun or a normalized absolute path to bun")),
    bundle: Schema.Struct({
      // Both output checks require the original directory tree and diagnostics.
      entry: Schema.Literal("[dir]/[name].[ext]"),
      splitting: Schema.Boolean,
      throw: Schema.Literal(false),
    }),
  }),
  harness: Schema.Struct({
    isolation: Schema.Literal("--isolate"),
    serial: Schema.Literal("--no-file-parallelism"),
    reporter: Schema.Literal("--reporter=json"),
    outputFile: Schema.Literal("--outputFile"),
  }),
})

export const decodeConfig = Schema.decodeUnknownSync(configSchema, { onExcessProperty: "error" })

const decoded = decodeConfig(settings)
Object.freeze(decoded.browser.viewport)
Object.freeze(decoded.stdio.bundle)
for (const section of Object.values(decoded)) Object.freeze(section)
export const config = Object.freeze(decoded)
export const fixtureAddress = `${config.fixtures.scheme}://${config.fixtures.host}`

export const deskConditions = Object.freeze({
  width: config.scenarios.desktopWidth,
  height: config.scenarios.desktopHeight,
  colorScheme: config.rendering.colorScheme,
})
