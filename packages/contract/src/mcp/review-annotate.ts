import { Schema } from "effect"
import { InputMark } from "./markers.ts"
export { Acknowledgment as ReviewAnnotateResult } from "./tool-result.ts"

export const ReviewAnnotateInput = Schema.Struct({
  review_id: Schema.String,
  markers: Schema.optionalKey(Schema.Array(InputMark)),
  comment: Schema.optionalKey(Schema.String),
}).check(Schema.makeFilter((request) =>
  (request.markers !== undefined && request.markers.length > 0) || request.comment !== undefined ||
  { path: ["markers"], issue: "A mark or comment is required" },
  { toJsonSchema: () => ({ anyOf: [{ required: ["markers"], properties: { markers: { minItems: 1 } } }, { required: ["comment"] }] }) },
))
export type ReviewAnnotateInput = typeof ReviewAnnotateInput.Type
