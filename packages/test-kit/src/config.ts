import { isIPv4 } from "node:net"
import { posix } from "node:path"
import { Schema } from "effect"
import settings from "../config/shared.json" with { type: "json" }

const positiveInt = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const directory = Schema.String.check(Schema.isPattern(/^[\w-](?:[\w.-]*[\w-])?$/))
const configSchema = Schema.Struct({
  playwright: Schema.Struct({
    testDir: Schema.String.check(Schema.isPattern(/^\.\/[\w-](?:[\w.-]*[\w-])?(?:\/[\w-](?:[\w.-]*[\w-])?)*$/)),
    outputDirectoryName: directory,
    snapshotPathTemplate: Schema.String.check(Schema.isPattern(/^(?:[\w-](?:[\w.-]*[\w-])?\/)+\{testFileDir\}\/\{arg\}\{ext\}$/)),
    // The controller verifies one attempt per test.
    retries: Schema.Literal(0),
    workers: positiveInt,
    reporter: Schema.Literals(["list", "line", "dot"]),
  }),
  browser: Schema.Struct({
    viewport: Schema.Struct({ width: positiveInt, height: positiveInt }),
    deviceScaleFactor: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
  }),
  fixtures: Schema.Struct({
    scheme: Schema.Literal("http"),
    host: Schema.String.check(Schema.makeFilter((host) =>
      isIPv4(host) && host.startsWith("127.") || "Expected an IPv4 loopback address")),
    port: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 65535 })),
    keepAliveIntervalMs: positiveInt,
  }),
  stdio: Schema.Struct({
    childTimeoutMs: positiveInt,
    killSignal: Schema.Literals(["SIGKILL", "SIGTERM"]),
    probeTimeoutMs: positiveInt,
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
