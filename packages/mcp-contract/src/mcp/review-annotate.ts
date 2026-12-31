import { annotationContent } from "@easter-review-desk/domain-schemas/mark"
import { Schema } from "effect"
import { InputMark } from "./markers.ts"
export { Acknowledgment as ReviewAnnotateResult } from "./tool-result.ts"

export const ReviewAnnotateInput = Schema.Struct({
  review_id: Schema.String,
  markers: Schema.optionalKey(Schema.Array(InputMark)),
  comment: Schema.optionalKey(Schema.String),
}).check(annotationContent("markers"))
export type ReviewAnnotateInput = typeof ReviewAnnotateInput.Type
