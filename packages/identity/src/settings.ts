import { Schema } from "effect"

export const extensionScheme = "chrome-extension://"
export const extensionOrigin = Schema.String.check(Schema.makeFilter((value) =>
  value.startsWith(extensionScheme) && /^[a-p]{32}$/.test(value.slice(extensionScheme.length))))

export const identitySettings = Schema.Struct({
  mcp: Schema.Struct({
    skillUri: Schema.NonEmptyString,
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
    extensionOrigins: Schema.Tuple([extensionOrigin, extensionOrigin]).check(
      Schema.makeFilter(([first, second]) => first !== second || "Extension origins must be distinct"),
    ),
  }),
})

export type IdentitySettings = typeof identitySettings.Type
