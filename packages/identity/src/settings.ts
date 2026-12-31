import { Schema } from "effect"

export const identitySettings = Schema.Struct({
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
})

export type IdentitySettings = typeof identitySettings.Type
