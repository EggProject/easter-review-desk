import { Schema } from "effect"
export { Acknowledgment as DeskOpenResult } from "./tool-result.ts"

export const DeskOpenInput = Schema.Union([
  Schema.Struct({ review_id: Schema.String }),
  Schema.Struct({ screen: Schema.Literals(["inbox", "decisions", "submissions"]) }),
], { mode: "oneOf" })
export type DeskOpenInput = typeof DeskOpenInput.Type
