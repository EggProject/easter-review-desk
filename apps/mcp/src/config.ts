import { isIPv4 } from "node:net"
import { Schema } from "effect"
import settings from "../config.json" with { type: "json" }

const configSchema = Schema.Struct({
  // SDK 2.5 exposes only legacy revisions through SUPPORTED_PROTOCOL_VERSIONS.
  protocolVersion: Schema.Literal("2026-07-28"),
  legacy: Schema.Literal("reject"),
  redirect: Schema.Literal("error"),
  pictureMode: Schema.Literal("600"),
  picturePrefix: Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,248}$/)),
  pictureExtension: Schema.String.check(Schema.isPattern(/^\.png$/i)),
  skillUri: Schema.String.check(Schema.isPattern(/^skill:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-zA-Z0-9_-]+\.md$/)),
  projectAddress: Schema.String.check(Schema.makeFilter((value) => {
    if (!URL.canParse(value)) return false
    const { hostname } = new URL(value)
    return isIPv4(hostname) && hostname.startsWith("127.") && value === `http://${hostname}:0`
  })),
  minify: Schema.Boolean,
  idleTimeoutSeconds: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 })),
  disableLogger: Schema.Boolean,
})

const decode = Schema.decodeUnknownSync(configSchema, { onExcessProperty: "error" })
export const decodeConfig = (input: unknown) => Object.freeze(decode(input))
export const config = decodeConfig(settings)
