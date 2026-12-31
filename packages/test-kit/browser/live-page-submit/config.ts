import { config } from "@easter-review-desk/browser-harness/config"
import { Schema } from "effect"
import settings from "../../config/live-page-submit.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const port = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 65535 }))
const schema = Schema.Struct({
  evidenceIssue: positive,
  uxEvidenceIssue: positive,
  headlessChannel: Schema.Literal("chromium"),
  historyExcludedArgument: Schema.Literal("--disable-back-forward-cache"),
  xvfb: Schema.String.check(Schema.isPattern(/^(?:\/(?:[\w-]+\/)+)?Xvfb$/)),
  displayArg: Schema.Literal("-displayfd"),
  noListenArg: Schema.Literal("-nolisten"),
  screenArg: Schema.Literal("-screen"),
  positionArg: Schema.Literal("--window-position"),
  displayFd: Schema.Literal(1),
  disableTransport: Schema.Literal("tcp"),
  screen: Schema.Literal(0),
  depth: Schema.Literal(24),
  displayVariable: Schema.Literal("DISPLAY"),
  profile: Schema.String.check(Schema.isPattern(/^chrome(?:-[\w-]+)?$/)),
  profileRetries: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThanOrEqualTo(0)),
  headless: Schema.Literal(false),
  viewport: Schema.Null,
  ignoreArg: Schema.Literal("--disable-extensions"),
  debugArg: Schema.Literal("--enable-unsafe-extension-debugging"),
  position: Schema.Literal("0,0"),
  sizeArg: Schema.Literal("--window-size"),
  scaleArg: Schema.Literal("--force-device-scale-factor"),
  x11: Schema.String.check(Schema.isPattern(/^(?:\/(?:[\w-]+\/)+)?libX11\.so\.6$/)),
  cairo: Schema.String.check(Schema.isPattern(/^(?:\/(?:[\w-]+\/)+)?libcairo\.so\.2$/)),
  width: positive,
  height: positive,
  refusalWidth: positive,
  refusalHeight: positive,
  servicePort: port,
  decoyPort: port,
}).check(Schema.makeFilter(({ servicePort, decoyPort }) =>
  config.fixtures.port === 0 || (config.fixtures.port !== servicePort && config.fixtures.port !== decoyPort)
    || "Concurrent fixture ports must be different"))

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSettings(settings))
export const viewport = Object.freeze({ width: suite.width, height: suite.height })
export const evidenceUrl = new URL(`../../../../docs/evidence/issue-${String(suite.evidenceIssue)}/`, import.meta.url)
