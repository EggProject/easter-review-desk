import { Schema } from "effect"
import { MarkColor, MarkPicture } from "./mark.ts"

export const Submission = Schema.Struct({ id: Schema.String, pageUrl: Schema.String, pageTitle: Schema.String, sentAt: Schema.String, marks: Schema.Array(Schema.Struct({ picture: MarkPicture, note: Schema.String, color: Schema.optionalKey(MarkColor) })), sessionId: Schema.optional(Schema.String), issueKey: Schema.optional(Schema.String) })
export type Submission = typeof Submission.Type
