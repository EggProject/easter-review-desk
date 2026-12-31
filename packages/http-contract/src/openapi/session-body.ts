import { Predicate, Schema } from "effect"
import { SessionIdentity } from "../http/sessions/group.ts"

// The session codec preserves the JSON shape, but its encoded record hides the required fields from OpenAPI.
const sessionBody = Schema.toJsonSchemaDocument(Schema.toType(SessionIdentity), { onExcessProperty: "error" }).schema

function describeJsonBody(body: unknown): void {
  if (!Predicate.isObject(body) || !Predicate.isObject(body.content)) {
    throw new Error("Expected a session body with content")
  }
  const media = body.content["application/json"]
  if (!Predicate.isObject(media)) throw new Error("Expected a JSON session body")
  media.schema = sessionBody
}

export function documentSessionBody(operation: Record<string, unknown>): Record<string, unknown> {
  if (operation.requestBody !== undefined) describeJsonBody(operation.requestBody)
  if (!Predicate.isObject(operation.responses)) throw new Error("Expected session responses")
  for (const [status, response] of Object.entries(operation.responses)) {
    if (/^2\d\d$/.test(status)) describeJsonBody(response)
  }
  return operation
}
