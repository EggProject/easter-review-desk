import { Schema } from "effect"
import settings from "../../../config/extension-install.json" with { type: "json" }

const integer = Schema.Number.check(Schema.isInt32())
const positive = integer.check(Schema.isGreaterThan(0))
const nonnegative = integer.check(Schema.isGreaterThanOrEqualTo(0))
const segment = Schema.String.check(Schema.isPattern(/^[\w.-]+(?: [\w.-]+)*$/), Schema.makeFilter((s) => s !== "." && s !== ".."))
const relative = Schema.String.check(Schema.makeFilter((path) =>
  path.split("/").every(Schema.is(segment)) || "Expected a relative path without traversal"))

const schema = Schema.Struct({
  installation: Schema.Struct({
    paths: Schema.Struct({
      chrome: relative,
      cuaDriver: relative,
      fixtures: relative.check(Schema.isPattern(/\.ts$/)),
    }),
    waits: Schema.Struct({
      stopTimeoutMs: positive,
      reportTimeoutMs: positive,
    }),
    chrome: Schema.Struct({
      width: positive,
      height: positive,
      noFirstRun: Schema.Boolean,
      noDefaultBrowserCheck: Schema.Boolean,
      mockKeychain: Schema.Boolean,
      basicPasswordStore: Schema.Boolean,
      disableTranslate: Schema.Boolean,
    }),
    profile: Schema.Struct({
      prefix: segment,
      directory: segment,
      preferences: segment,
      securePreferences: segment,
      unpackedLocation: positive,
      maxRetries: nonnegative,
      retryDelayMs: nonnegative,
    }).check(
      Schema.makeFilter((p) =>
        p.preferences.toLowerCase() !== p.securePreferences.toLowerCase() || "Expected distinct preference files"),
      Schema.makeFilter((p) =>
        Schema.is(nonnegative)(p.maxRetries * p.retryDelayMs) || "Final retry delay exceeds the timer range"),
    ),
    driver: Schema.Struct({
      swift: Schema.String.check(Schema.isPattern(/^(?:\/(?:[\w.-]+\/)*)?swift$/)),
      maxBufferBytes: positive,
      maxElements: positive,
      maxImageDimension: nonnegative,
      layer: integer,
      includeScreenshot: Schema.Boolean,
    }),
    linux: Schema.Struct({
      python: Schema.String.check(Schema.isPattern(/^(?:\/(?:[\w-][\w.-]*\/)*)?python3(?:\.\d+)?$/)),
      commandFlag: Schema.Literal("-c"),
      desktop: nonnegative,
      nameLine: nonnegative,
    }),
  }).check(Schema.makeFilter(({ chrome, driver }) =>
    driver.maxImageDimension === 0 || driver.maxImageDimension >= Math.max(chrome.width, chrome.height)
      || "Evidence must preserve the window dimensions")),
})

export const decodeProbeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })

export function decodeInstallation(input: unknown) {
  const { installation } = decodeProbeConfig(input)
  for (const section of Object.values(installation)) Object.freeze(section)
  return Object.freeze(installation)
}

export const installation = decodeInstallation(settings)
