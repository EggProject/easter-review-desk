import type { DeskSnapshot, LiveEvent } from "@easter-review-desk/http-contract/events/events"

export type { Shot } from "@easter-review-desk/domain-schemas/media"
export type { Review, ReviewKind, ReviewStatus } from "@easter-review-desk/domain-schemas/review"

export type Screen =
  | { name: "inbox" }
  | { name: "review"; reviewId: string; decisionId?: string }
  | { name: "decisions" }
  | { name: "submissions" }

export type Snapshot = typeof DeskSnapshot.Type
export type DeskEvent = typeof LiveEvent.Type

export interface DeskState extends Snapshot {
  screen: Screen
  now: string
}
