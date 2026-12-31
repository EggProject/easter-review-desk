import { Schema } from "effect"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Marker } from "@easter-review-desk/domain-schemas/mark"
import { Comment, Review } from "@easter-review-desk/domain-schemas/review"
import { Session } from "@easter-review-desk/domain-schemas/session"
import { Submission } from "@easter-review-desk/domain-schemas/submission"

export const DeskSnapshot = Schema.Struct({ reviews: Schema.Array(Review), decisions: Schema.Array(Decision), submissions: Schema.Array(Submission), sessions: Schema.Array(Session), issues: Schema.Array(Schema.Struct({ key: Schema.String, title: Schema.String })) })
const EventVariants = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("preferences") }),
  Schema.Struct({ kind: Schema.Literal("snapshot"), state: DeskSnapshot }),
  Schema.Struct({ kind: Schema.Literal("review"), review: Review }),
  Schema.Struct({ kind: Schema.Literal("decision"), decision: Decision }),
  Schema.Struct({ kind: Schema.Literal("comment"), reviewId: Schema.String, comment: Comment }),
  Schema.Struct({ kind: Schema.Literal("mark"), reviewId: Schema.String, mark: Marker }),
  Schema.Struct({ kind: Schema.Literal("submission"), submission: Submission }),
])
const eventKinds = EventVariants.members.map((member) => member.fields.kind.literal)
const EventInput = Schema.Record(Schema.String, Schema.Unknown).check(Schema.makeFilter((event) =>
  eventKinds.some((kind) => kind === event.kind) || { path: ["kind"], issue: "Unknown event kind" },
), Schema.makeFilter((event) =>
  event.kind !== "preferences" || Object.keys(event).length === 1 || "Preferences events cannot carry data",
))
export const LiveEvent = EventInput.pipe(Schema.decodeTo(EventVariants))
