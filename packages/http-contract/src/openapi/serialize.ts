import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { Predicate } from "effect"
import type { OpenApi } from "effect/http-api"

export const serializeOpenApi = (document: OpenApi.OpenAPISpec): string => `${JSON.stringify(
  { ...document, openapi: contractConfig.openApiVersion, info: { ...document.info, version: contractConfig.apiVersion } },
  (_key, value: unknown) => Predicate.isObject(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
    : value,
  contractConfig.openApiIndent,
)}\n`
