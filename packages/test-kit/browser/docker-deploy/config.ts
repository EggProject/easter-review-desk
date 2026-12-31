import { Schema } from "effect"
import settings from "../../config/docker-deploy.json" with { type: "json" }

const name = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/))
const path = Schema.String.check(Schema.isPattern(/^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/))
const schema = Schema.Struct({
  evidenceDirectory: Schema.String.check(Schema.isPattern(/^issue-\d+$/)),
  composeFile: path,
  envFile: path,
  service: name,
  projectPrefix: name,
  socket: Schema.String.check(Schema.isPattern(/^(?:\/[\w.-]+)+\.sock$/)),
  targetVariable: Schema.String.check(Schema.isPattern(/^[A-Z][A-Z0-9_]*$/)),
  healthy: Schema.Literal("health_status: healthy"),
  started: Schema.Literal("start"),
  scaleFlag: Schema.Literal("--force-device-scale-factor"),
})

// The local Compose health check uses seconds. The Engine API expects nanoseconds.
const seconds = Schema.String.check(Schema.isPattern(/^[1-9]\d*s$/))
const healthcheck = {
  interval: seconds, timeout: seconds, start_period: seconds, retries: Schema.Int.check(Schema.isGreaterThan(0)),
}
export const appFields = {
  command: Schema.Array(Schema.String),
  healthcheck: Schema.Struct({
    test: Schema.Tuple([Schema.Literal("CMD"), Schema.String, Schema.String, Schema.String]),
    ...healthcheck,
  }),
}
const image = Schema.String.check(Schema.isPattern(/^sha256:[a-f0-9]{64}$/))
export const postgresFields = {
  environment: Schema.Struct({
    POSTGRES_DB: Schema.NonEmptyString, POSTGRES_USER: Schema.NonEmptyString,
    POSTGRES_PASSWORD_FILE: Schema.Literal("/run/secrets/postgres_password"),
    POSTGRES_INITDB_ARGS: Schema.NonEmptyString,
  }),
  healthcheck: Schema.Struct({
    test: Schema.Tuple([Schema.Literal("CMD"), Schema.Literal("pg_isready"), Schema.String, Schema.String, Schema.String]),
    ...healthcheck,
  }),
}
const Target = Schema.Struct({
  image,
  postgres: Schema.Struct({ image, ...postgresFields }),
  network: name,
  data: Schema.String.check(Schema.isPattern(/^\/[^:]+$/)),
  user: Schema.String.check(Schema.isPattern(/^\d+:\d+$/)),
  timezone: Schema.NonEmptyString,
  ...appFields,
})
export type Target = typeof Target.Type

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const deploy = Object.freeze(decodeConfig(settings))
export const decodeTarget = Schema.decodeUnknownSync(Schema.fromJsonString(Target), { onExcessProperty: "error" })
export const evidence = new URL(`../../../../docs/evidence/${deploy.evidenceDirectory}/`, import.meta.url)
