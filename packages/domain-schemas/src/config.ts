import { Result, Schema, SemVer } from "effect"
import settings from "../config.json" with { type: "json" }

const positive = Schema.Int.check(Schema.isGreaterThan(0))
const panes = positive.check(Schema.isLessThanOrEqualTo(2))
const version = Schema.String.check(Schema.makeFilter((value) => Result.isSuccess(SemVer.parse(value))))
const receiptLength = (value: {
  readonly frameNameBytes: number
  readonly frameEscapeUnits: number
  readonly frameOverheadBytes: number
}) => value.frameNameBytes * value.frameEscapeUnits + value.frameOverheadBytes

const configuration = Schema.Struct({
  frameNameBytes: positive.check(Schema.isLessThan(2 ** 16)),
  frameEscapeUnits: Schema.Int.check(Schema.isGreaterThanOrEqualTo("\\u0000".length)),
  // UUID, safe integer round, token, proof and JSON syntax take up to 204 bytes.
  frameOverheadBytes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(204)),
  envelopeIdLength: positive,
  taskVersion: version,
  minHtmlPanes: panes,
  maxHtmlPanes: panes,
  openApiOutput: Schema.String.check(
    Schema.isMaxLength("../../".length + 255),
    Schema.isPattern(/^\.\.\/\.\.\/openapi(?:-[a-z0-9]+)*\.json$/),
  ),
  openApiIndent: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10 })),
  apiVersion: version,
  openApiVersion: Schema.String.check(Schema.isPattern(/^3\.1\.[0-2]$/)),
  reviewTestOrigin: Schema.String.check(Schema.makeFilter((value) => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return (url.protocol === "http:" || url.protocol === "https:") && url.origin === value && url.port !== "0"
  })),
}).check(
  Schema.makeFilter((value) => value.minHtmlPanes <= value.maxHtmlPanes || "Inverted pane bounds"),
  Schema.makeFilter((value) => Number.isSafeInteger(receiptLength(value)) || "Unsafe frame receipt length"),
)

const decode = Schema.decodeUnknownSync(configuration, { onExcessProperty: "error" })
export const decodeContractConfig = (input: unknown) => Object.freeze(decode(input))
export const contractConfig = decodeContractConfig(settings)
export const frameReceiptLimit = receiptLength(contractConfig)
