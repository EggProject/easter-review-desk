import { Schema } from "effect"
import { MarkPicture } from "./mark.ts"

export const Submission = Schema.Struct({ id: Schema.String, pageUrl: Schema.String, pageTitle: Schema.String, sentAt: Schema.String, marks: Schema.Array(Schema.Struct({ picture: MarkPicture, note: Schema.String })), sessionId: Schema.optional(Schema.String), issueKey: Schema.optional(Schema.String) })
export type Submission = typeof Submission.Type
