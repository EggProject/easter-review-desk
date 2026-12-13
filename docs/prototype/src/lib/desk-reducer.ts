import { decisionProblem } from "./review-logic"
import { nextDecisionId } from "./review-view"
import { ARRIVAL_REVIEW_ID, arrivalReview } from "./sample-data"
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
  const id = nextDecisionId(state)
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
  if (decisionProblem(review, action)) return state

  const note = action.note.trim()
  const option = review.options.find((option) => option.id === action.optionId)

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
  }
  return replaceReview(state, {
    ...review,
    comments: [...review.comments, comment],
  })
}

function addMarker(state: DeskState, action: Action<"add-marker">): DeskState {
  const review = findReview(state, action.reviewId)
  if (review?.status !== "waiting-user") return state

  const note = action.marker.note.trim()
  if (!note) return state

  const n = Math.max(0, ...review.markers.map((marker) => marker.n)) + 1
  const marker: Marker = {
    ...action.marker,
    note,
    id: `m-${review.id}-${n}`,
    n,
    author: "user",
  }
  const marked = { ...review, markers: [...review.markers, marker] }
  if (marked.kind !== "batch") return replaceReview(state, marked)
  // A frame drawn on a picture of a batch says the picture needs a change. The picture keeps its own note.
  return replaceReview(state, {
    ...marked,
    frames: marked.frames.map((frame) =>
      frame.id === marker.frameId ? { ...frame, verdict: "change" } : frame
    ),
  })
}

function updateMarker(
  state: DeskState,
  action: Action<"update-marker">
): DeskState {
  const review = findReview(state, action.reviewId)
  if (review?.status !== "waiting-user") return state

  const note = action.note.trim()
  const current = review.markers.find((marker) => marker.id === action.markerId)
  // The agent's marks are what the person answers, so only the person's own can change.
  if (!note || current?.author !== "user") return state

  const updated: Marker = { ...current, note }
  if (action.color) updated.color = action.color
  if (action.shape) updated.shape = action.shape
  return replaceReview(state, {
    ...review,
    markers: review.markers.map((marker) =>
      marker.id === updated.id ? updated : marker
    ),
  })
}

function deleteMarker(
  state: DeskState,
  action: Action<"delete-marker">
): DeskState {
  const review = findReview(state, action.reviewId)
  if (review?.status !== "waiting-user") return state

  const current = review.markers.find((marker) => marker.id === action.markerId)
  // The agent's marks are what the person answers, so only the person's own can go.
  if (current?.author !== "user") return state

  const markers = review.markers.filter((marker) => marker.id !== current.id)
  const without = { ...review, markers }
  if (without.kind !== "batch") return replaceReview(state, without)
  // A picture asks for a change through its note or the person's marks. With neither left it is unreviewed again.
  const marksLeft = markers.some(
    (marker) => marker.frameId === current.frameId && marker.author === "user"
  )
  return replaceReview(state, {
    ...without,
    frames: without.frames.map((frame) => {
      if (frame.id !== current.frameId || frame.verdict !== "change")
        return frame
      if (marksLeft || frame.note) return frame
      const open: Frame = { ...frame }
      delete open.verdict
      return open
    }),
  })
}

function setFrameVerdict(
  state: DeskState,
  action: Action<"set-frame-verdict">
): DeskState {
  const review = findWaitingBatch(state, action.reviewId)
  if (!review) return state
  if (!review.frames.some((frame) => frame.id === action.frameId)) return state

  const note = action.verdict === "change" ? action.note?.trim() : undefined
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
  // A picture marked as fine asks for nothing: the person's marks on it go with its note.
  const markers =
    action.verdict === "ok"
      ? review.markers.filter(
          (marker) =>
            marker.frameId !== action.frameId || marker.author !== "user"
        )
      : review.markers
  return replaceReview(state, { ...review, frames, markers })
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
    // A picture may need a change for its own note, for the marks the person drew on it, or for both.
    note: changedFrames
      .flatMap((frame) => {
        const place = `${frame.page}, ${frame.shot.width}`
        return [
          ...(frame.note ? [`${place}: ${frame.note}`] : []),
          ...review.markers
            .filter(
              (marker) =>
                marker.frameId === frame.id && marker.author === "user"
            )
            .map((marker) => `${place}, ${marker.n}. jelölés: ${marker.note}`),
        ]
      })
      .join("\n"),
  })
}

function simulateArrival(state: DeskState): DeskState {
  if (findReview(state, ARRIVAL_REVIEW_ID)) return state

  return { ...state, reviews: [arrivalReview(), ...state.reviews] }
}

function assignSubmission(
  state: DeskState,
  action: Action<"assign-submission">
): DeskState {
  const submission = state.submissions.find((item) => item.id === action.id)
  if (!submission) return state
  if (submission.sessionId !== undefined || submission.issueKey !== undefined)
    return state
  if (action.sessionId === undefined && action.issueKey === undefined)
    return state
  if (
    action.sessionId !== undefined &&
    !state.sessions.some((item) => item.id === action.sessionId)
  )
    return state
  if (
    action.issueKey !== undefined &&
    !state.issues.some((item) => item.key === action.issueKey)
  )
    return state
  return {
    ...state,
    submissions: state.submissions.map((item) =>
      item.id === action.id
        ? { ...item, sessionId: action.sessionId, issueKey: action.issueKey }
        : item
    ),
  }
}

function openScreen(
  state: DeskState,
  action: Action<"open-screen">
): DeskState {
  return { ...state, screen: action.screen }
}

export function deskReducer(state: DeskState, action: DeskAction): DeskState {
  switch (action.type) {
    case "assign-submission":
      return assignSubmission(state, action)
    case "open-screen":
      return openScreen(state, action)
    case "decide":
      return decide(state, action)
    case "add-comment":
      return addComment(state, action)
    case "add-marker":
      return addMarker(state, action)
    case "update-marker":
      return updateMarker(state, action)
    case "delete-marker":
      return deleteMarker(state, action)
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
