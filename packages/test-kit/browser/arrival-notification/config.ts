import { config, fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { Schema } from "effect"
import settings from "../../config/arrival-notification.json" with { type: "json" }

const remoteHost = Schema.String.check(
  Schema.isMaxLength(253),
  Schema.isPattern(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/),
  Schema.makeFilter((host) => !host.endsWith(".localhost") || "Expected a remote DNS name"),
)
const directory = Schema.String.check(Schema.isPattern(/^(?:[\w-]+\/)+$/))
const png = Schema.String.check(Schema.isPattern(/^[\w-]+\.png$/))
const schema = Schema.Struct({
  probeBase: Schema.String.check(Schema.isPattern(/^\/(?!api\/)(?:[\w-]+\/)+$/)),
  remoteHost,
  evidenceDirectory: directory,
  unchangedView: png,
  counterOnly: png,
  notificationOpen: png,
}).check(Schema.makeFilter(({ unchangedView, counterOnly, notificationOpen }) =>
  new Set([unchangedView, counterOnly, notificationOpen].map((name) => name.toLowerCase())).size === 3
  || "Expected distinct evidence filenames"))

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeConfig(settings))

export const probeBase = suite.probeBase

export function resolverRule({ remoteHost }: typeof suite) {
  return `--host-resolver-rules=MAP ${remoteHost} ${config.fixtures.host}`
}

export function deskOrigins({ remoteHost }: typeof suite, port: number) {
  return {
    desk: `${fixtureAddress}:${String(port)}`,
    remoteDesk: `${config.fixtures.scheme}://${remoteHost}:${String(port)}`,
  }
}
