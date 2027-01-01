import { isIP } from "node:net"
import { Context, Schema } from "effect"

export const hostName = Schema.String.check(Schema.makeFilter((host) =>
  (isIP(host) !== 0 && !host.includes("%")) || (host.length <= 253 &&
    URL.parse(`http://${host}`)?.hostname === host.toLowerCase() && host.split(".").every((label) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))))

export const portNumber = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 65_535 }))

// Distinct forms separate durable paths from temporary directories.
export const segment = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/), Schema.isMaxLength(255))
const prefix = Schema.String.check(Schema.isPattern(/^\.[a-zA-Z0-9_-]+-$/), Schema.isMaxLength(249))

export const storageSettings = Schema.Struct({
  storage: Schema.Struct({
    media: segment,
    intakePrefix: prefix,
    payload: segment,
    singleFile: segment,
    archivePrefix: prefix,
    submissionPrefix: prefix,
    pictures: segment,
    pictureExtension: Schema.Literal(".png"),
    noFollow: Schema.Literal(true),
  }).check(Schema.makeFilter((s) =>
    (s.intakePrefix.length + s.payload.length <= 248 && s.submissionPrefix.length + s.pictures.length <= 248) ||
    "Staging names must leave room for a hyphen and six random characters")),
  database: Schema.Struct({
    postgres: Schema.Struct({
      port: portNumber.check(Schema.isGreaterThan(0)),
      // The store's writers rely on serialized transactions.
      maxConnections: Schema.Literal(1),
      // Keep byte-order sorting stable across installations.
      collation: Schema.Literal("C"),
    }),
  }),
  mediaReadBytes: Schema.Int.check(Schema.isGreaterThan(0)),
  archiveWriteConcurrency: Schema.Int.check(Schema.isGreaterThan(0)),
  archiveBatchChunks: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 64 })),
})

export class StorageSettings extends Context.Service<StorageSettings, typeof storageSettings.Type>()(
  "@easter-review-desk/storage/StorageSettings",
) {}
