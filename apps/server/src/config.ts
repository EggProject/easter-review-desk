import { isIP } from "node:net"
import { Logger, Result, Schema, SemVer } from "effect"
import settings from "../config.json" with { type: "json" }

export const hostName = Schema.String.check(Schema.makeFilter((host) =>
  (isIP(host) !== 0 && !host.includes("%")) || (host.length <= 253 &&
    URL.parse(`http://${host}`)?.hostname === host.toLowerCase() && host.split(".").every((label) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))))

export const portNumber = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 65_535 }))
export const publishedOrigin = (protocols: readonly string[], wildcards: readonly string[]) =>
  Schema.String.check(Schema.makeFilter((value) => {
    const url = URL.parse(value)
    return url !== null && url.origin === value && protocols.includes(url.protocol) &&
      !wildcards.includes(url.hostname) && url.port !== "0" &&
      Schema.is(hostName)(url.hostname.replace(/^\[|\]$/g, ""))
  }))

export const compatible = ({ deskOrigin, htmlOrigin, port, htmlPort }: {
  readonly deskOrigin: string | null | undefined
  readonly htmlOrigin: string | null | undefined
  readonly port: number
  readonly htmlPort: number | null | undefined
}) => {
  if (deskOrigin && htmlOrigin && new URL(deskOrigin).host === new URL(htmlOrigin).host) {
    return "deskOrigin and htmlOrigin must use distinct authorities"
  }
  return htmlPort === undefined || htmlPort === null || (htmlPort !== port && !!deskOrigin && !!htmlOrigin) ||
    "htmlPort requires both origins and must differ from port"
}

const unique = (values: readonly string[]) => new Set(values).size === values.length
const local = Schema.Literals(["localhost", "127.0.0.1", "[::1]"])
const path = Schema.String.check(Schema.isPattern(/^\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/))
const extensionScheme = "chrome-extension://"
const extensionOrigin = Schema.String.check(Schema.makeFilter((value) =>
  value.startsWith(extensionScheme) && /^[a-p]{32}$/.test(value.slice(extensionScheme.length))))
export const isExtensionOrigin = Schema.is(extensionOrigin)
export const tokenBytes = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 64 }))

// Distinct forms separate durable paths, SQLite sidecars and temporary directories.
const segment = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/), Schema.isMaxLength(255))
const prefix = Schema.String.check(Schema.isPattern(/^\.[a-zA-Z0-9_-]+-$/), Schema.isMaxLength(249))

const configSchema = Schema.Struct({
  mcp: Schema.Struct({
    skillUri: Schema.NonEmptyString,
    types: Schema.NonEmptyArray(Schema.String.check(Schema.isPattern(/^[a-z]+\/[a-z0-9.+-]+$/))),
    maxBytes: Schema.Int.check(Schema.isGreaterThan(0)),
    maxPending: Schema.Int.check(Schema.isGreaterThan(0)),
    transferSeconds: Schema.Int.check(Schema.isGreaterThan(0)),
    accessTokenExpiresIn: Schema.Int.check(Schema.isGreaterThan(0)),
    refreshTokenExpiresIn: Schema.Int.check(Schema.isGreaterThan(0)),
    protocolVersion: Schema.Literal("2026-07-28"),
    legacyProtocolVersion: Schema.Literal("2025-06-18"),
    scope: Schema.String.check(Schema.isPattern(/^[a-z][a-z:_-]*$/)),
  }),
  auth: Schema.Struct({
    apiKeyRateLimitEnabled: Schema.Boolean,
    secretFile: Schema.Literal("auth.env"),
    secretBytes: Schema.Int.check(Schema.isBetween({ minimum: 32, maximum: 64 })),
    attempts: Schema.Int.check(Schema.isGreaterThan(0)),
    lockMs: Schema.Int.check(Schema.isGreaterThan(0)),
  }),
  storage: Schema.Struct({
    database: Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]+\.sqlite$/), Schema.isMaxLength(247)),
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
  version: Schema.String.check(Schema.makeFilter((value) => Result.isSuccess(SemVer.parse(value)))),
  listener: Schema.Struct({
    host: hostName,
    port: portNumber,
    deskOrigin: Schema.NullOr(Schema.String),
    htmlOrigin: Schema.NullOr(Schema.String),
    htmlPort: Schema.NullOr(portNumber),
  }),
  aliases: Schema.NonEmptyArray(local).check(Schema.makeFilter(unique)),
  wildcards: Schema.NonEmptyArray(Schema.Literals(["0.0.0.0", "[::]"])).check(Schema.makeFilter(unique)),
  wildcardDestination: local,
  protocols: Schema.NonEmptyArray(Schema.Literals(["http:", "https:"])).check(Schema.makeFilter(unique)),
  idleSeconds: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 })),
  database: Schema.Struct({
    driver: Schema.Literals(["sqlite", "postgres"]),
    postgres: Schema.Struct({
      port: portNumber.check(Schema.isGreaterThan(0)),
      // The store's writers rely on serialized transactions, as with the single SQLite connection.
      maxConnections: Schema.Literal(1),
      // Byte-order sorting keeps the API responses identical to SQLite's BINARY comparison.
      collation: Schema.Literal("C"),
    }),
  }),
  archiveWriteConcurrency: Schema.Int.check(Schema.isGreaterThan(0)),
  archiveBatchChunks: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 64 })),
  maxRequestBytes: Schema.Int.check(Schema.isGreaterThan(0)),
  extension: Schema.Struct({
    origin: Schema.Union([Schema.Literal(extensionScheme), extensionOrigin]),
    method: Schema.Literal("POST"),
    submissionSuffix: Schema.Literal("/"),
  }),
  frame: Schema.Struct({
    keyBytes: Schema.Int.check(Schema.isBetween({ minimum: 32, maximum: 64 })),
    tokenBytes,
    cacheControl: Schema.Literals(["no-store", "no-store, private"]),
    sandbox: Schema.Literals(["sandbox allow-scripts allow-same-site-none-cookies", "sandbox allow-scripts allow-same-site-none-cookies; object-src 'none'"]),
    contentTypeOptions: Schema.Literal("nosniff"),
  }),
  static: Schema.Struct({
    web: Schema.String.check(Schema.isPattern(/^\.\.\/\.\.\/\.\.\/web\/dist(?:-[a-z0-9]+)*\/$/)),
    document: Schema.String.check(Schema.isPattern(/^\.\.\/\.\.\/\.\.\/\.\.\/packages\/contract\/openapi(?:-[a-z0-9]+)*\.json$/)),
    index: Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]+\.html$/)),
    rootPath: Schema.Union([Schema.Literal("/"), path]),
    indexPath: path,
    documentPath: path,
  }).check(Schema.makeFilter((s) => unique([s.rootPath, s.indexPath, s.documentPath]) ||
    "Static routes must be distinct")),
  delivery: Schema.Struct({
    hashedFolder: Schema.Literal("/assets/"),
    hashedCacheControl: Schema.Literal("public, max-age=31536000, immutable"),
    cacheControl: Schema.Literal("no-cache"),
    gzipLevel: Schema.Literals([1, 2, 3, 4, 5, 6, 7, 8, 9]),
  }),
  tests: Schema.Struct({
    minifyMcp: Schema.Boolean,
    pairConcurrency: Schema.Int.check(Schema.isGreaterThanOrEqualTo(2)),
    fanoutConcurrency: Schema.Literal("unbounded"),
    bunBodyLimit: Schema.Literal(134217728),
    intakeBodyLimit: Schema.Int,
    recordingBytes: Schema.Int,
    recordingCrc32: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 0xffffffff })),
    recordingSha256: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
    multipartBytes: Schema.Int,
    blockBytes: Schema.Int.check(Schema.isGreaterThan(0)),
    archiveReadBytes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 2 ** 31 - 1 })),
    disableLogger: Schema.Boolean,
    shutdownMs: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 ** 31 - 1 })),
    disableListenLog: Schema.Boolean,
    signInBytes: Schema.Int.check(Schema.isGreaterThan(0)),
    database: Schema.Struct({
      variable: Schema.String.check(Schema.isPattern(/^[A-Z][A-Z0-9_]*$/)),
      pglite: Schema.Literal("pglite"),
      pgliteDirectory: segment,
      sqliteOnly: Schema.Array(Schema.String.check(Schema.isPattern(/^test\/[\w./*-]+$/))).check(Schema.makeFilter(unique)),
    }),
  }).check(Schema.makeFilter((t) =>
    (t.bunBodyLimit < t.recordingBytes && t.recordingBytes < t.multipartBytes &&
      t.multipartBytes < t.intakeBodyLimit && t.recordingBytes % t.blockBytes === 0) ||
    "Expected complete recording blocks and a multipart body between the two listener limits")),
}).check(Schema.makeFilter(({ aliases, wildcardDestination, wildcards, protocols, listener }) => {
  if (wildcards.length !== 2) return "wildcards must cover IPv4 and IPv6"
  if (!aliases.includes(wildcardDestination)) return "wildcardDestination must be a local alias"
  const valid = Schema.is(publishedOrigin(protocols, wildcards))
  if (listener.deskOrigin !== null && !valid(listener.deskOrigin)) return "Invalid listener.deskOrigin"
  if (listener.htmlOrigin !== null && !valid(listener.htmlOrigin)) return "Invalid listener.htmlOrigin"
  return compatible(listener)
}))

const decode = Schema.decodeUnknownSync(configSchema, { onExcessProperty: "error" })
export const decodeConfig = (value: unknown) => {
  const decoded = decode(value)
  for (const section of Object.values(decoded)) Object.freeze(section)
  return Object.freeze(decoded)
}

export const config = decodeConfig(settings)
export const { storage } = config

// Fixture stdout carries a single JSON readiness line.
export const fixtureLogs = Logger.layer([Logger.withConsoleError(Logger.formatLogFmt)])
