import { Schema } from "effect"

export const decodeBrowserUser = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  mcp: Schema.optionalKey(Schema.Boolean), dataFolder: Schema.String, email: Schema.String, password: Schema.String, origin: Schema.URLFromString, redirect: Schema.optionalKey(Schema.String),
})))

export const decodeBrowserAccess = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  token: Schema.NonEmptyString, protocolVersion: Schema.NonEmptyString,
})))
