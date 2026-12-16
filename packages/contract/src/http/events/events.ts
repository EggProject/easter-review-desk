import { Schema } from "effect"
import { Decision } from "../../domain/decision.ts"
import { Marker } from "../../domain/mark.ts"
import { Comment, Review } from "../../domain/review.ts"
import { Session } from "../../domain/session.ts"
import { Submission } from "../../domain/submission.ts"
import { DeskOpenInput } from "../../mcp/desk-open.ts"

export const RedirectTarget = DeskOpenInput.annotate({ parseOptions: { onExcessProperty: "error" } })
export const RedirectRequest = Schema.Struct({
  kind: Schema.Literal("redirect"),
  target: Schema.Union([
    DeskOpenInput.members[0].pipe(Schema.fieldsAssign({ title: Schema.String })),
    DeskOpenInput.members[1],
  ], { mode: "oneOf" }).annotate({ parseOptions: { onExcessProperty: "error" } }),
})

export const DeskSnapshot = Schema.Struct({ reviews: Schema.Array(Review), decisions: Schema.Array(Decision), submissions: Schema.Array(Submission), sessions: Schema.Array(Session), issues: Schema.Array(Schema.Struct({ key: Schema.String, title: Schema.String })) })
const EventVariants = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("snapshot"), state: DeskSnapshot }),
  Schema.Struct({ kind: Schema.Literal("review"), review: Review }),
  Schema.Struct({ kind: Schema.Literal("decision"), decision: Decision }),
  Schema.Struct({ kind: Schema.Literal("comment"), reviewId: Schema.String, comment: Comment }),
  Schema.Struct({ kind: Schema.Literal("mark"), reviewId: Schema.String, mark: Marker }),
  Schema.Struct({ kind: Schema.Literal("submission"), submission: Submission }),
  RedirectRequest,
])
const eventKinds = EventVariants.members.map((member) => member.fields.kind.literal)
const EventInput = Schema.Record(Schema.String, Schema.Unknown).check(Schema.makeFilter((event) =>
  eventKinds.some((kind) => kind === event.kind) || { path: ["kind"], issue: "Unknown event kind" },
))
export const LiveEvent = EventInput.pipe(Schema.decodeTo(EventVariants))
