import { expect, it, vi } from "vitest"
import { deskReducer } from "./desk-reducer"
import * as sampleData from "./sample-data"
import type { BatchReview, DeskAction, DeskState, Review } from "./types"

const reviewId = "r-price"
const batchId = "r-admin-batch"
const marker = { x: 0, y: 0, w: 1, h: 1, note: " jel " }

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(deepFreeze)
  }
  return value
}

const sample = deepFreeze(sampleData.initialDeskState())

function reviewFrom(state: DeskState, id = reviewId): Review {
  const review = state.reviews.find((review) => review.id === id)
  if (!review) throw new Error(`Missing test review: ${id}`)
  return review
}

function batchFrom(state: DeskState): BatchReview {
  const review = reviewFrom(state, batchId)
  if (review.kind !== "batch") throw new Error("Missing test batch")
  return review
}

function withReview(review: Review): DeskState {
  return {
    ...sample,
    reviews: sample.reviews.map((item) =>
      item.id === review.id ? review : item
    ),
  }
}

function apply(state: DeskState, action: DeskAction): DeskState {
  return deskReducer(deepFreeze(state), action)
}

function expectIgnored(action: DeskAction, state = sample): void {
  expect(apply(state, action)).toBe(state)
}

function withFrameNote(): DeskState {
  const batch = batchFrom(sample)
  const [first, ...rest] = batch.frames
  return withReview({
    ...batch,
    frames: [{ ...first, verdict: "change", note: "régi" }, ...rest],
  })
}

it("open-screen sets the screen", () => {
  const screen = { name: "review", reviewId } as const
  const result = apply(sample, { type: "open-screen", screen })
  expect(result.screen).toEqual(screen)
})

it("simulate-arrival puts the arrival review first", () => {
  const result = apply(sample, { type: "simulate-arrival" })
  expect(result.reviews.map((review) => review.id)).toEqual([
    sampleData.arrivalReview().id,
    ...sample.reviews.map((review) => review.id),
  ])
})

it("a second simulate-arrival returns the same state without building the review", () => {
  const arrived = apply(sample, { type: "simulate-arrival" })
  const buildArrival = vi.spyOn(sampleData, "arrivalReview")
  try {
    expectIgnored({ type: "simulate-arrival" }, arrived)
    expect(buildArrival).not.toHaveBeenCalled()
  } finally {
    buildArrival.mockRestore()
  }
})

it("decide ignores an unknown review", () => {
  expectIgnored({
    type: "decide",
    reviewId: "missing",
    outcome: "accepted",
    note: "",
  })
})

it("add-comment ignores an unknown review", () => {
  expectIgnored({ type: "add-comment", reviewId: "missing", text: "szöveg" })
})

it("add-marker ignores an unknown review", () => {
  expectIgnored({ type: "add-marker", reviewId: "missing", marker })
})

it("set-frame-verdict ignores an unknown review", () => {
  expectIgnored({
    type: "set-frame-verdict",
    reviewId: "missing",
    frameId: batchFrom(sample).frames[0].id,
    verdict: "ok",
  })
})

it("accept-remaining-frames ignores an unknown review", () => {
  expectIgnored({ type: "accept-remaining-frames", reviewId: "missing" })
})

it("finish-batch ignores an unknown review", () => {
  expectIgnored({ type: "finish-batch", reviewId: "missing" })
})

it("decide accepted with an option records the decision and updates the last round", () => {
  const review = reviewFrom(sample)
  const option = { ...review.options[0], label: "Első lehetőség" }
  const state = {
    ...withReview({ ...review, options: [option] }),
    decisions: [
      { ...sample.decisions[0], id: "D-0003" },
      { ...sample.decisions[1], id: "D-0041" },
    ],
  }
  const note = "Megfelel."
  const result = apply(state, {
    type: "decide",
    reviewId,
    outcome: "accepted",
    optionId: option.id,
    note,
  })
  const [decision, ...priorDecisions] = result.decisions
  const updated = reviewFrom(result)
  expect(decision).toMatchObject({
    id: "D-0042",
    reviewId,
    outcome: "accepted",
    optionId: option.id,
    optionLabel: option.label,
    note,
    at: state.now,
  })
  expect(priorDecisions.map(({ id }) => id)).toEqual(["D-0003", "D-0041"])
  expect(updated.decisionId).toBe(decision.id)
  expect(updated.rounds.at(-1)).toMatchObject({ outcome: "accepted", note })
  review.rounds.slice(0, -1).forEach((round, index) => {
    expect(updated.rounds[index]).toBe(round)
  })
  expect(updated.status).toBe("decided")
})

it("decide accepted with an empty note stores the empty note", () => {
  const result = apply(sample, {
    type: "decide",
    reviewId,
    outcome: "accepted",
    optionId: "a",
    note: "",
  })
  expect(result.decisions[0].reviewId).toBe(reviewId)
  expect(result.decisions[0].note).toBe("")
})

it("decide ignores a batch review", () => {
  expectIgnored({
    type: "decide",
    reviewId: batchId,
    outcome: "accepted",
    note: "",
  })
})

it("decide accepted requires an option when the review offers options", () => {
  expectIgnored({ type: "decide", reviewId, outcome: "accepted", note: "" })
})

it("decide accepted-with-changes with a note sets waiting-agent", () => {
  const result = apply(sample, {
    type: "decide",
    reviewId,
    outcome: "accepted-with-changes",
    optionId: "a",
    note: "Új méretet kérek.",
  })
  expect(result.decisions[0].outcome).toBe("accepted-with-changes")
  expect(reviewFrom(result).status).toBe("waiting-agent")
})

it("decide rejected without an option omits optionId and sets waiting-agent", () => {
  const result = apply(sample, {
    type: "decide",
    reviewId,
    outcome: "rejected",
    note: "Másik megoldást kérek.",
  })
  expect(result.decisions[0]).toMatchObject({
    outcome: "rejected",
    optionLabel: "Egyik sem",
  })
  expect(result.decisions[0]).not.toHaveProperty("optionId")
  expect(reviewFrom(result).status).toBe("waiting-agent")
})

it("decide accepted-with-changes with a blank note returns the same state", () => {
  expectIgnored({
    type: "decide",
    reviewId,
    outcome: "accepted-with-changes",
    optionId: "a",
    note: " \t",
  })
})

it("decide rejected with a blank note returns the same state", () => {
  expectIgnored({ type: "decide", reviewId, outcome: "rejected", note: " " })
})

it("decide with an unknown option returns the same state", () => {
  expectIgnored({
    type: "decide",
    reviewId,
    outcome: "accepted",
    optionId: "missing",
    note: "",
  })
})

it("decide on a review outside waiting-user returns the same state", () => {
  expectIgnored({
    type: "decide",
    reviewId: "r-checkout3",
    outcome: "accepted",
    optionId: "a",
    note: "",
  })
})

it("decide stores the note trimmed", () => {
  const result = apply(sample, {
    type: "decide",
    reviewId,
    outcome: "accepted",
    optionId: "a",
    note: "  Megfelel. \n",
  })
  expect(result.decisions[0].note).toBe("Megfelel.")
  expect(reviewFrom(result).rounds.at(-1)?.note).toBe("Megfelel.")
})

it("add-comment appends a numbered user comment with trimmed text and time", () => {
  const review = reviewFrom(sample)
  const result = apply(sample, {
    type: "add-comment",
    reviewId,
    text: "  Megnéztem. \n",
  })
  const comments = reviewFrom(result).comments
  expect(comments.slice(0, -1).map(({ id }) => id)).toEqual(
    review.comments.map(({ id }) => id)
  )
  expect(comments.at(-1)).toEqual({
    id: `c-${reviewId}-${review.comments.length + 1}`,
    author: "user",
    text: "Megnéztem.",
    at: sample.now,
  })
})

it("add-comment with blank text returns the same state", () => {
  expectIgnored({ type: "add-comment", reviewId, text: " \n" })
})

it("add-comment works on a decided review", () => {
  const id = "r-checkout3"
  const result = apply(sample, {
    type: "add-comment",
    reviewId: id,
    text: "Jelzés",
  })
  const updated = reviewFrom(result, id)
  expect(updated.status).toBe("decided")
  expect(updated.comments.at(-1)?.text).toBe("Jelzés")
})

it("add-marker appends a trimmed user marker numbered above the highest marker", () => {
  const review = reviewFrom(sample)
  const state = withReview({
    ...review,
    markers: [
      { ...review.markers[0], id: `m-${reviewId}-7`, n: 7 },
      review.markers[1],
    ],
  })
  const result = apply(state, { type: "add-marker", reviewId, marker })
  const markers = reviewFrom(result).markers
  expect(markers.map(({ id }) => id)).toEqual([
    `m-${reviewId}-7`,
    review.markers[1].id,
    `m-${reviewId}-8`,
  ])
  expect(markers.at(-1)).toEqual({
    ...marker,
    id: `m-${reviewId}-8`,
    n: 8,
    author: "user",
    note: "jel",
  })
})

it("add-marker on a review without markers gives n 1", () => {
  const state = withReview({ ...reviewFrom(sample), markers: [] })
  const result = apply(state, { type: "add-marker", reviewId, marker })
  expect(reviewFrom(result).markers[0]).toMatchObject({
    id: `m-${reviewId}-1`,
    n: 1,
  })
})

it("add-marker on a picture of a batch marks the picture as needing a change", () => {
  const frame = batchFrom(sample).frames[0]
  const result = apply(sample, {
    type: "add-marker",
    reviewId: batchId,
    marker: { ...marker, frameId: frame.id },
  })
  const frames = batchFrom(result).frames
  expect(frames[0]).toEqual({ ...frame, verdict: "change" })
  expect(frames.slice(1)).toEqual(batchFrom(sample).frames.slice(1))
  expect(batchFrom(result).markers.at(-1)).toMatchObject({
    frameId: frame.id,
    note: "jel",
  })
})

it("add-marker on a picture of a batch keeps the note of the picture", () => {
  const state = withFrameNote()
  const frame = batchFrom(state).frames[0]
  const result = apply(state, {
    type: "add-marker",
    reviewId: batchId,
    marker: { ...marker, frameId: frame.id },
  })
  expect(batchFrom(result).frames[0]).toEqual(frame)
})

it("add-marker on a picture marked as fine turns it into needing a change", () => {
  const batch = batchFrom(sample)
  const [first, ...rest] = batch.frames
  const state = withReview({
    ...batch,
    frames: [{ ...first, verdict: "ok" }, ...rest],
  })
  const result = apply(state, {
    type: "add-marker",
    reviewId: batchId,
    marker: { ...marker, frameId: first.id },
  })
  expect(batchFrom(result).frames[0].verdict).toBe("change")
})

it("add-marker on a decided review returns the same state", () => {
  expectIgnored({ type: "add-marker", reviewId: "r-checkout3", marker })
})

it("add-marker with a blank note returns the same state", () => {
  expectIgnored({
    type: "add-marker",
    reviewId,
    marker: { ...marker, note: " \t" },
  })
})

it("set-frame-verdict ok without a note removes the existing note", () => {
  const state = withFrameNote()
  const frameId = batchFrom(state).frames[0].id
  const result = apply(state, {
    type: "set-frame-verdict",
    reviewId: batchId,
    frameId,
    verdict: "ok",
  })
  const [frame] = batchFrom(result).frames
  expect(frame.verdict).toBe("ok")
  expect(frame).not.toHaveProperty("note")
})

it("set-frame-verdict ok drops a supplied note", () => {
  const result = apply(sample, {
    type: "set-frame-verdict",
    reviewId: batchId,
    frameId: batchFrom(sample).frames[0].id,
    verdict: "ok",
    note: "  Megfelel. ",
  })
  const [frame] = batchFrom(result).frames
  expect(frame.verdict).toBe("ok")
  expect(frame).not.toHaveProperty("note")
})

it("set-frame-verdict change with a note stores both", () => {
  const result = apply(sample, {
    type: "set-frame-verdict",
    reviewId: batchId,
    frameId: batchFrom(sample).frames[0].id,
    verdict: "change",
    note: " Legyen nagyobb. ",
  })
  expect(batchFrom(result).frames[0]).toMatchObject({
    verdict: "change",
    note: "Legyen nagyobb.",
  })
})

it("set-frame-verdict change with a blank note returns the same state", () => {
  expectIgnored({
    type: "set-frame-verdict",
    reviewId: batchId,
    frameId: batchFrom(sample).frames[0].id,
    verdict: "change",
    note: " \t",
  })
})

it("set-frame-verdict with an unknown frame returns the same state", () => {
  expectIgnored({
    type: "set-frame-verdict",
    reviewId: batchId,
    frameId: "missing",
    verdict: "ok",
  })
})

it("set-frame-verdict on a non-batch review returns the same state", () => {
  expectIgnored({
    type: "set-frame-verdict",
    reviewId,
    frameId: batchFrom(sample).frames[0].id,
    verdict: "ok",
  })
})

it("accept-remaining-frames on a non-batch review returns the same state", () => {
  expectIgnored({ type: "accept-remaining-frames", reviewId })
})

it("finish-batch on a non-batch review returns the same state", () => {
  expectIgnored({ type: "finish-batch", reviewId })
})

it("set-frame-verdict on a decided batch returns the same state", () => {
  const batch = batchFrom(sample)
  expectIgnored(
    {
      type: "set-frame-verdict",
      reviewId: batchId,
      frameId: batch.frames[0].id,
      verdict: "ok",
    },
    withReview({ ...batch, status: "decided" })
  )
})

it("accept-remaining-frames on a decided batch returns the same state", () => {
  expectIgnored(
    { type: "accept-remaining-frames", reviewId: batchId },
    withReview({ ...batchFrom(sample), status: "decided" })
  )
})

it("finish-batch on a decided batch returns the same state", () => {
  const batch = batchFrom(sample)
  expectIgnored(
    { type: "finish-batch", reviewId: batchId },
    withReview({
      ...batch,
      status: "decided",
      frames: batch.frames.map((frame) => ({ ...frame, verdict: "ok" })),
    })
  )
})

it("accept-remaining-frames marks every open frame ok and leaves other frames as they were", () => {
  const state = withFrameNote()
  const result = apply(state, {
    type: "accept-remaining-frames",
    reviewId: batchId,
  })
  const frames = batchFrom(state).frames
  const updated = batchFrom(result).frames
  expect(updated.map(({ id }) => id)).toEqual(frames.map(({ id }) => id))
  frames.forEach((frame, index) => {
    if (frame.verdict) {
      expect(updated[index]).toBe(frame)
    } else {
      expect(updated[index]).toEqual({ ...frame, verdict: "ok" })
    }
  })
})

it("finish-batch with an open frame returns the same state", () => {
  expectIgnored({ type: "finish-batch", reviewId: batchId })
})

it("finish-batch with every frame ok accepts the batch without an option or note", () => {
  const answered = apply(sample, {
    type: "accept-remaining-frames",
    reviewId: batchId,
  })
  const result = apply(answered, { type: "finish-batch", reviewId: batchId })
  expect(result.decisions[0]).toMatchObject({
    outcome: "accepted",
    optionLabel: "26 rendben, 0 változtatás kell",
    note: "",
  })
  expect(result.decisions[0]).not.toHaveProperty("optionId")
  expect(batchFrom(result).status).toBe("decided")
})

it("finish-batch with two changed frames records notes in frame order and sets waiting-agent", () => {
  const batch = batchFrom(sample)
  const [first, second, ...rest] = batch.frames
  const state = withReview({
    ...batch,
    frames: [
      { ...first, page: "Záró oldal", verdict: "change", note: "Nagyobb gomb" },
      {
        ...second,
        page: "Első oldal",
        verdict: "change",
        note: "Rövidebb cím",
      },
      ...rest.map((frame) => ({ ...frame, verdict: "ok" as const })),
    ],
  })
  const result = apply(state, { type: "finish-batch", reviewId: batchId })
  expect(result.decisions[0]).toMatchObject({
    outcome: "accepted-with-changes",
    optionLabel: "24 rendben, 2 változtatás kell",
    note: "Záró oldal, 390: Nagyobb gomb\nElső oldal, 1440: Rövidebb cím",
  })
  expect(batchFrom(result).status).toBe("waiting-agent")
})

it("finish-batch writes the person's marks of a changed picture into the note", () => {
  const marked = apply(sample, {
    type: "add-marker",
    reviewId: batchId,
    marker: {
      ...marker,
      note: "kilóg",
      frameId: batchFrom(sample).frames[4].id,
    },
  })
  const noted = apply(marked, {
    type: "set-frame-verdict",
    reviewId: batchId,
    frameId: batchFrom(sample).frames[5].id,
    verdict: "change",
    note: "túl sötét",
  })
  const both = apply(noted, {
    type: "add-marker",
    reviewId: batchId,
    marker: {
      ...marker,
      note: "itt is",
      frameId: batchFrom(sample).frames[5].id,
    },
  })
  const closed = apply(both, {
    type: "accept-remaining-frames",
    reviewId: batchId,
  })
  const result = apply(closed, { type: "finish-batch", reviewId: batchId })
  const [first, second] = [4, 5].map((index) => {
    const frame = batchFrom(sample).frames[index]
    return `${frame.page}, ${frame.shot.width}`
  })
  const numbers = batchFrom(both)
    .markers.filter((item) => item.author === "user")
    .map((item) => item.n)
  expect(result.decisions[0].note).toBe(
    [
      `${first}, ${numbers[0]}. jelölés: kilóg`,
      `${second}: túl sötét`,
      `${second}, ${numbers[1]}. jelölés: itt is`,
    ].join("\n")
  )
})

it("assigns valid targets to an unassigned submission", () => {
  const item = sample.submissions[0]
  const action = {
    type: "assign-submission",
    id: item.id,
    sessionId: sample.sessions[0].id,
    issueKey: sample.issues[0].key,
  } as const
  expect(apply(sample, action).submissions[0]).toEqual({
    ...item,
    sessionId: action.sessionId,
    issueKey: action.issueKey,
  })
  expect(
    apply(sample, { ...action, issueKey: undefined }).submissions[0].sessionId
  ).toBe(action.sessionId)
  expect(
    apply(sample, { ...action, sessionId: undefined }).submissions[0].issueKey
  ).toBe(action.issueKey)
})

it("ignores an unknown submission", () => {
  expectIgnored({
    type: "assign-submission",
    id: "missing",
    sessionId: sample.sessions[0].id,
  })
})

it("keeps an existing assignment", () => {
  for (const assignment of [
    { sessionId: sample.sessions[0].id },
    { issueKey: sample.issues[0].key },
  ]) {
    const state = {
      ...sample,
      submissions: [{ ...sample.submissions[0], ...assignment }],
    }
    expectIgnored(
      {
        type: "assign-submission",
        id: state.submissions[0].id,
        sessionId: sample.sessions[1].id,
      },
      state
    )
  }
})

it("ignores an empty assignment", () => {
  expectIgnored({ type: "assign-submission", id: sample.submissions[0].id })
})

it("ignores an unknown session", () => {
  expectIgnored({
    type: "assign-submission",
    id: sample.submissions[0].id,
    sessionId: "missing",
    issueKey: sample.issues[0].key,
  })
})

it("ignores an unknown issue", () => {
  expectIgnored({
    type: "assign-submission",
    id: sample.submissions[0].id,
    sessionId: sample.sessions[0].id,
    issueKey: "missing",
  })
})

it("keeps the first assignment after a second assignment", () => {
  const id = sample.submissions[0].id
  const first = apply(sample, {
    type: "assign-submission",
    id,
    sessionId: sample.sessions[0].id,
  })
  const second = apply(first, {
    type: "assign-submission",
    id,
    issueKey: sample.issues[0].key,
  })
  expect(second).toBe(first)
  expect(second.submissions[0].sessionId).toBe(sample.sessions[0].id)
  expect(second.submissions[0].issueKey).toBeUndefined()
})

it("preserves an added marker colour and leaves an omitted colour absent", () => {
  const colored = apply(sample, {
    type: "add-marker",
    reviewId,
    marker: { ...marker, color: "red" },
  })
  expect(reviewFrom(colored).markers.at(-1)?.color).toBe("red")
  const plain = apply(sample, { type: "add-marker", reviewId, marker })
  expect(reviewFrom(plain).markers.at(-1)).not.toHaveProperty("color")
})

function withUserMarker() {
  const state = apply(sample, { type: "add-marker", reviewId, marker })
  return { state, added: reviewFrom(state).markers.at(-1)! }
}

it("update-marker changes the note, the colour and the shape of the person's own mark", () => {
  const { state, added } = withUserMarker()
  const result = apply(state, {
    type: "update-marker",
    reviewId,
    markerId: added.id,
    note: " más ",
    color: "green",
    shape: "ellipse",
  })
  expect(reviewFrom(result).markers.at(-1)).toEqual({
    ...added,
    note: "más",
    color: "green",
    shape: "ellipse",
  })
})

it("update-marker keeps the colour and the shape when none is given", () => {
  const { state, added } = withUserMarker()
  const result = apply(state, {
    type: "update-marker",
    reviewId,
    markerId: added.id,
    note: "más",
  })
  expect(reviewFrom(result).markers.at(-1)).toEqual({ ...added, note: "más" })
})

it("update-marker ignores a blank note, an unknown mark and a mark of the agent", () => {
  const { state, added } = withUserMarker()
  const agent = reviewFrom(state).markers.find(
    (item) => item.author === "agent"
  )!
  for (const [markerId, note] of [
    [added.id, "  "],
    ["missing", "más"],
    [agent.id, "más"],
  ])
    expect(
      deskReducer(state, { type: "update-marker", reviewId, markerId, note })
    ).toBe(state)
})

it("update-marker on a decided review returns the same state", () => {
  expectIgnored({
    type: "update-marker",
    reviewId: "r-checkout3",
    markerId: "any",
    note: "más",
  })
})

it("delete-marker removes the person's own mark and keeps the others", () => {
  const { state, added } = withUserMarker()
  const result = apply(state, {
    type: "delete-marker",
    reviewId,
    markerId: added.id,
  })
  expect(reviewFrom(result).markers).toEqual(reviewFrom(sample).markers)
})

it("delete-marker ignores an unknown mark, a mark of the agent and a decided review", () => {
  const { state } = withUserMarker()
  const agent = reviewFrom(state).markers.find(
    (item) => item.author === "agent"
  )!
  for (const markerId of ["missing", agent.id])
    expect(
      deskReducer(state, { type: "delete-marker", reviewId, markerId })
    ).toBe(state)
  expectIgnored({
    type: "delete-marker",
    reviewId: "r-checkout3",
    markerId: "any",
  })
})

function withFrameMarks(count: number) {
  const frameId = batchFrom(sample).frames[0].id
  let state: DeskState = sample
  for (let index = 0; index < count; index++)
    state = apply(state, {
      type: "add-marker",
      reviewId: batchId,
      marker: { ...marker, frameId },
    })
  const own = batchFrom(state).markers.filter(
    (item) => item.frameId === frameId && item.author === "user"
  )
  return { state, frameId, own }
}

it("delete-marker of the last own mark of a picture without a note makes the picture unreviewed again", () => {
  const { state, own } = withFrameMarks(1)
  const result = apply(state, {
    type: "delete-marker",
    reviewId: batchId,
    markerId: own[0].id,
  })
  expect(batchFrom(result).frames[0]).not.toHaveProperty("verdict")
  expect(batchFrom(result).frames[0].id).toBe(batchFrom(sample).frames[0].id)
})

it("delete-marker keeps the verdict of a picture that still has a mark or a note", () => {
  const two = withFrameMarks(2)
  const oneLeft = apply(two.state, {
    type: "delete-marker",
    reviewId: batchId,
    markerId: two.own[0].id,
  })
  expect(batchFrom(oneLeft).frames[0].verdict).toBe("change")

  const noted = apply(withFrameNote(), {
    type: "add-marker",
    reviewId: batchId,
    marker: { ...marker, frameId: two.frameId },
  })
  const added = batchFrom(noted).markers.at(-1)!
  const noteLeft = apply(noted, {
    type: "delete-marker",
    reviewId: batchId,
    markerId: added.id,
  })
  expect(batchFrom(noteLeft).frames[0]).toMatchObject({
    verdict: "change",
    note: "régi",
  })
})

it("set-frame-verdict ok removes the person's marks of that picture and keeps every other mark", () => {
  const { state, frameId, own } = withFrameMarks(2)
  const result = apply(state, {
    type: "set-frame-verdict",
    reviewId: batchId,
    frameId,
    verdict: "ok",
  })
  expect(own).toHaveLength(2)
  expect(batchFrom(result).markers).toEqual(batchFrom(sample).markers)
  expect(batchFrom(result).frames[0].verdict).toBe("ok")
})
