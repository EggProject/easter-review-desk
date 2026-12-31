import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Equal } from "effect"
import type { DeskEvent, DeskState, Review } from "./types.ts"

export function upsert<T extends { id: string }>(items: readonly T[], item: T): readonly T[] {
  return items.some(({ id }) => id === item.id)
    ? items.map((current) => current.id === item.id ? item : current)
    : [...items, item]
}

function updateReview(state: DeskState, reviewId: string, update: (review: Review) => Review): DeskState {
  return {
    ...state,
    reviews: state.reviews.map((review) => review.id === reviewId ? update(review) : review),
  }
}

function recordDecision(review: Review, decision: Decision): Review {
  return {
    ...review,
    status: decision.outcome === "accepted" ? "decided" : "waiting-agent",
    decisionId: decision.id,
    rounds: review.rounds.map((round, index) => index === review.rounds.length - 1
      ? {
        ...round,
        outcome: decision.outcome,
        note: decision.note,
        ...(decision.batch && { batch: decision.batch }),
      }
      : round),
  }
}

export function reduceDesk(state: DeskState, event: DeskEvent): DeskState {
  switch (event.kind) {
    case "preferences":
      return state
    case "snapshot":
      return {
        ...state,
        ...event.state,
        // An unchanged list must not restart an active decision search.
        decisions: Equal.equals(state.decisions, event.state.decisions) ? state.decisions : event.state.decisions,
      }
    case "review":
      return { ...state, reviews: upsert(state.reviews, event.review) }
    case "decision":
      if (state.decisions.some(({ id }) => id === event.decision.id)) return state
      return {
        ...updateReview(state, event.decision.reviewId, (review) => recordDecision(review, event.decision)),
        decisions: [event.decision, ...state.decisions],
      }
    case "comment":
      return updateReview(state, event.reviewId, (review) => ({
        ...review, comments: upsert(review.comments, event.comment),
      }))
    case "mark":
      return updateReview(state, event.reviewId, (review) => {
        const markers = upsert(review.markers, event.mark)
        if (review.kind !== "batch" || event.mark.author !== "user") return { ...review, markers }
        const [first, ...rest] = review.frames
        const markFrame = (frame: typeof first): typeof first => frame.id === event.mark.frameId
          ? { ...frame, verdict: "change" }
          : frame
        return {
          ...review,
          markers,
          frames: [markFrame(first), ...rest.map(markFrame)],
        }
      })
    case "submission":
      return { ...state, submissions: upsert(state.submissions, event.submission) }
  }
}
