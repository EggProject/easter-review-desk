import { arrivalReview } from "./sample-data"
import type {
  BatchReview,
  Comment,
  Decision,
  DeskAction,
  DeskState,
  Frame,
  Marker,
  Review,
} from "./types"

type Action<Type extends DeskAction["type"]> = Extract<
  DeskAction,
  { type: Type }
>

function findReview(state: DeskState, reviewId: string): Review | undefined {
  return state.reviews.find((review) => review.id === reviewId)
}

function findWaitingBatch(
  state: DeskState,
  reviewId: string
): BatchReview | undefined {
  const review = findReview(state, reviewId)
  if (review?.kind === "batch" && review.status === "waiting-user") {
    return review
  }
  return undefined
}

function replaceReview(state: DeskState, updated: Review): DeskState {
  return {
    ...state,
    reviews: state.reviews.map((review) =>
      review.id === updated.id ? updated : review
    ),
  }
}

function recordDecision(
  state: DeskState,
  review: Review,
  choice: Pick<Decision, "outcome" | "note" | "optionLabel" | "optionId">
): DeskState {
  const numbers = state.decisions.map((decision) =>
    Number(decision.id.slice(2))
  )
  const nextNumber = Math.max(0, ...numbers) + 1
  const id = `D-${String(nextNumber).padStart(4, "0")}`
  const decision: Decision = {
    id,
    reviewId: review.id,
    reviewTitle: review.title,
    issueKey: review.issueKey,
    sessionId: review.sessionId,
    at: state.now,
    ...choice,
  }
  const { outcome, note } = choice
  const lastRoundIndex = review.rounds.length - 1
  const rounds = review.rounds.map((round, index) =>
    index === lastRoundIndex ? { ...round, outcome, note } : round
  )
  const updated = replaceReview(state, {
    ...review,
    decisionId: id,
    rounds,
    status: outcome === "accepted" ? "decided" : "waiting-agent",
  })
  return { ...updated, decisions: [decision, ...state.decisions] }
}

function decide(state: DeskState, action: Action<"decide">): DeskState {
  const review = findReview(state, action.reviewId)
  if (review?.status !== "waiting-user") return state

  const note = action.note.trim()
  if (action.outcome !== "accepted" && !note) return state

  const option = review.options.find((option) => option.id === action.optionId)
  if (action.optionId !== undefined && !option) return state

  return recordDecision(state, review, {
    outcome: action.outcome,
    note,
    optionLabel: option?.label ?? "Egyik sem",
    ...(action.optionId === undefined ? {} : { optionId: action.optionId }),
  })
}

function addComment(
  state: DeskState,
  action: Action<"add-comment">
): DeskState {
  const review = findReview(state, action.reviewId)
  if (!review) return state

  const text = action.text.trim()
  if (!text) return state

  const comment: Comment = {
    id: `c-${review.id}-${review.comments.length + 1}`,
    author: "user",
    text,
    at: state.now,
    ...(action.markerId === undefined ? {} : { markerId: action.markerId }),
  }
  return replaceReview(state, {
    ...review,
    comments: [...review.comments, comment],
  })
}

function addMarker(state: DeskState, action: Action<"add-marker">): DeskState {
  const review = findReview(state, action.reviewId)
  if (!review) return state

  const n = Math.max(0, ...review.markers.map((marker) => marker.n)) + 1
  const marker: Marker = {
    ...action.marker,
    note: action.marker.note.trim(),
    id: `m-${review.id}-${n}`,
    n,
    author: "user",
  }
  return replaceReview(state, {
    ...review,
    markers: [...review.markers, marker],
  })
}

function setFrameVerdict(
  state: DeskState,
  action: Action<"set-frame-verdict">
): DeskState {
  const review = findWaitingBatch(state, action.reviewId)
  if (!review) return state
  if (!review.frames.some((frame) => frame.id === action.frameId)) return state

  const note = action.note?.trim()
  if (action.verdict === "change" && !note) return state

  const frames = review.frames.map((frame) => {
    if (frame.id !== action.frameId) return frame

    const updated: Frame = { ...frame, verdict: action.verdict }
    if (note === undefined) {
      delete updated.note
    } else {
      updated.note = note
    }
    return updated
  })
  return replaceReview(state, { ...review, frames })
}

function acceptRemainingFrames(
  state: DeskState,
  action: Action<"accept-remaining-frames">
): DeskState {
  const review = findWaitingBatch(state, action.reviewId)
  if (!review) return state

  const frames = review.frames.map((frame): Frame =>
    frame.verdict ? frame : { ...frame, verdict: "ok" }
  )
  return replaceReview(state, { ...review, frames })
}

function finishBatch(
  state: DeskState,
  action: Action<"finish-batch">
): DeskState {
  const review = findWaitingBatch(state, action.reviewId)
  if (!review) return state
  if (review.frames.some((frame) => !frame.verdict)) return state

  const changedFrames = review.frames.filter(
    (frame) => frame.verdict === "change"
  )
  const changeCount = changedFrames.length
  const okCount = review.frames.length - changeCount
  return recordDecision(state, review, {
    outcome: changeCount ? "accepted-with-changes" : "accepted",
    optionLabel: `${okCount} rendben, ${changeCount} változtatás kell`,
    note: changedFrames
      .map((frame) => `${frame.page}, ${frame.shot.width}: ${frame.note}`)
      .join("\n"),
  })
}

function simulateArrival(state: DeskState): DeskState {
  const review = arrivalReview()
  if (findReview(state, review.id)) return state

  return { ...state, reviews: [review, ...state.reviews] }
}

function openScreen(
  state: DeskState,
  action: Action<"open-screen">
): DeskState {
  return { ...state, screen: action.screen }
}

export function deskReducer(state: DeskState, action: DeskAction): DeskState {
  switch (action.type) {
    case "open-screen":
      return openScreen(state, action)
    case "decide":
      return decide(state, action)
    case "add-comment":
      return addComment(state, action)
    case "add-marker":
      return addMarker(state, action)
    case "set-frame-verdict":
      return setFrameVerdict(state, action)
    case "accept-remaining-frames":
      return acceptRemainingFrames(state, action)
    case "finish-batch":
      return finishBatch(state, action)
    case "simulate-arrival":
      return simulateArrival(state)
  }
  const unhandled: never = action
  throw new Error(`Unhandled desk action: ${JSON.stringify(unhandled)}`)
}
