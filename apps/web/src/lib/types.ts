import type { DeskSnapshot, LiveEvent } from "@easter-review-desk-mcp/contract/http/events/events"

export type { Shot } from "@easter-review-desk-mcp/contract/domain/media"
export type { Review, ReviewKind, ReviewStatus } from "@easter-review-desk-mcp/contract/domain/review"

export type Screen =
  | { name: "inbox" }
  | { name: "review"; reviewId: string }
  | { name: "decisions" }
  | { name: "submissions" }

export type Snapshot = typeof DeskSnapshot.Type
export type DeskEvent = typeof LiveEvent.Type

export interface DeskState extends Snapshot {
  screen: Screen
  now: string
}
