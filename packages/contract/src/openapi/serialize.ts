import { Predicate } from "effect"
import type { OpenApi } from "effect/http-api"

export const serializeOpenApi = (document: OpenApi.OpenAPISpec): string => `${JSON.stringify(
  document,
  (_key, value: unknown) => Predicate.isObject(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
    : value,
  2,
)}\n`
