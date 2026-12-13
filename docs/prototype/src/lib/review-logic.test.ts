import { expect, it } from "vitest"
import {
  batchProgress,
  decisionProblem,
  filterDecisions,
  filterReviews,
  groupReviews,
  inboxGroups,
  issueAfterClick,
  kindLabel,
  menuTooltip,
  neighbourWaitingIds,
  normalizeText,
  outcomeLabel,
  searchAll,
  sortReviews,
  statusLabel,
  waitingCount,
  waitingLabel,
  widthMismatch,
  wordDiff,
} from "./review-logic"
import type {
  Decision,
  DeskState,
  Outcome,
  Review,
  ReviewKind,
  ReviewStatus,
  Shot,
} from "./types"

const now = "2026-12-11T12:00:00Z"
const shot: Shot = {
  id: "shot",
  src: "",
  width: 390,
  measuredWidth: 390,
  height: 800,
  capturedAt: now,
  commit: "a1b2c3d",
  stale: false,
}
const firstReview: Review = {
  id: "first",
  kind: "single",
  title: "ÁRMÉRET",
  question: "FÉNYKÉP",
  page: "ÜZLET",
  issueKey: "MÉRET-1",
  sessionId: "worker",
  tags: ["KÉK"],
  status: "waiting-user",
  createdAt: now,
  rounds: [],
  options: [],
  markers: [],
  comments: [],
  sides: [],
}
const secondReview: Review = {
  ...firstReview,
  id: "second",
  kind: "batch",
  title: "Szín",
  question: "Megfelel?",
  page: "Kezdőlap",
  issueKey: "DEMO-2",
  sessionId: "coordinator",
  tags: ["zöld"],
  status: "decided",
  createdAt: "+002026-12-11T13:15:00+01:00",
  frames: [],
}
const issue = { key: firstReview.issueKey, title: "Áttekintés" }
const session = { id: firstReview.sessionId, name: "Teszt munkamenet" } as const
const decision: Decision = {
  id: "D-0042",
  reviewId: firstReview.id,
  reviewTitle: firstReview.title,
  issueKey: firstReview.issueKey,
  sessionId: firstReview.sessionId,
  outcome: "accepted",
  optionLabel: "Új változat",
  note: "JÓVÁHAGYVA",
  at: now,
}
const otherDecision: Decision = {
  ...decision,
  id: "D-0043",
  reviewId: secondReview.id,
  reviewTitle: secondReview.title,
  issueKey: secondReview.issueKey,
  sessionId: secondReview.sessionId,
  outcome: "rejected",
  optionLabel: "Korábbi változat",
  note: "Új kör",
}
const state: DeskState = {
  submissions: [],
  now,
  screen: { name: "inbox" },
  reviews: [secondReview, firstReview],
  decisions: [otherDecision, decision],
  issues: [issue],
  sessions: [{ ...session, role: "worker" }],
}

const reviewWithOption: Review = {
  ...firstReview,
  options: [{ id: "option", label: "", description: "", recommended: false }],
}

it("reports a kind problem for a batch before considering its choice", () => {
  expect(
    decisionProblem(secondReview, {
      outcome: "rejected",
      optionId: "unknown",
      note: "",
    })
  ).toBe("kind")
})

it("reports an option problem for a supplied option that does not exist", () => {
  for (const optionId of ["unknown", ""])
    expect(
      decisionProblem(reviewWithOption, {
        outcome: "rejected",
        optionId,
        note: "Javítást kérek.",
      })
    ).toBe("option")
})

it("requires a choice for acceptance when options are offered", () => {
  for (const outcome of ["accepted", "accepted-with-changes"] as const)
    expect(
      decisionProblem(reviewWithOption, { outcome, note: "Javítást kérek." })
    ).toBe("option")
})

it("requires a nonblank note for a verdict other than accepted", () => {
  for (const outcome of ["accepted-with-changes", "rejected"] as const)
    expect(
      decisionProblem(reviewWithOption, {
        outcome,
        optionId: "option",
        note: " \t",
      })
    ).toBe("note")
})

it("reports no problem for a valid choice", () => {
  expect(
    decisionProblem(reviewWithOption, {
      outcome: "accepted",
      optionId: "option",
      note: "",
    })
  ).toBeUndefined()
  expect(
    decisionProblem(firstReview, { outcome: "accepted", note: "" })
  ).toBeUndefined()
  expect(
    decisionProblem(reviewWithOption, {
      outcome: "rejected",
      note: "Javítást kérek.",
    })
  ).toBeUndefined()
  expect(
    decisionProblem(reviewWithOption, {
      outcome: "accepted-with-changes",
      optionId: "option",
      note: "Javítást kérek.",
    })
  ).toBeUndefined()
})

it("filters the inbox by scope and query, then sorts and groups the matching reviews", () => {
  const recent = {
    ...firstReview,
    id: "recent",
    createdAt: "2026-12-11T13:00:00Z",
  }
  const otherGroup = { ...recent, id: "other-group", issueKey: "OTHER" }
  const agent = {
    ...firstReview,
    id: "agent",
    status: "waiting-agent",
  } as const
  const differentTitle = {
    ...firstReview,
    id: "different-title",
    title: "Szín",
  }
  const inbox = {
    ...state,
    reviews: [firstReview, recent, otherGroup, agent, differentTitle],
  }
  const filter = {
    query: "armeret",
    order: "newest",
    groupBy: "issue",
  } as const

  expect(inboxGroups(inbox, { ...filter, scope: "waiting-user" })).toEqual([
    {
      key: firstReview.issueKey,
      label: "MÉRET-1 Áttekintés",
      reviews: [recent, firstReview],
    },
    { key: "OTHER", label: "OTHER", reviews: [otherGroup] },
  ])
  expect(
    inboxGroups(inbox, { ...filter, scope: "waiting-agent", groupBy: "none" })
  ).toEqual([{ key: "all", label: "", reviews: [agent] }])
})

it("includes decided reviews when the inbox scope is all", () => {
  expect(
    inboxGroups(state, { scope: "all", order: "oldest", groupBy: "none" })
  ).toEqual([{ key: "all", label: "", reviews: [firstReview, secondReview] }])
})

function expectUniqueLabels(labels: string[]): void {
  expect(labels.every((label) => label.trim().length > 0)).toBe(true)
  expect(new Set(labels).size).toBe(labels.length)
}

it("kindLabel gives each review kind a distinct non-empty label", () => {
  const values: Record<ReviewKind, true> = {
    "before-after": true,
    "spec-vs-result": true,
    "reference-vs-ours": true,
    single: true,
    variants: true,
    text: true,
    video: true,
    batch: true,
    html: true,
  }
  expectUniqueLabels((Object.keys(values) as ReviewKind[]).map(kindLabel))
})

it("statusLabel gives each review status a distinct non-empty label", () => {
  const values: Record<ReviewStatus, true> = {
    "waiting-user": true,
    "waiting-agent": true,
    decided: true,
    superseded: true,
  }
  expectUniqueLabels((Object.keys(values) as ReviewStatus[]).map(statusLabel))
})

it("outcomeLabel gives each outcome a distinct non-empty label", () => {
  const values: Record<Outcome, true> = {
    accepted: true,
    "accepted-with-changes": true,
    rejected: true,
  }
  expectUniqueLabels((Object.keys(values) as Outcome[]).map(outcomeLabel))
})

it("waitingLabel labels negative intervals and elapsed time boundaries", () => {
  const cases = [
    [59, "most"],
    [-60, "most"],
    [60, "1 perce"],
    [59 * 60, "59 perce"],
    [60 * 60, "1 órája"],
    [70 * 60, "1 óra 10 perce"],
    [(23 * 60 + 59) * 60, "23 óra 59 perce"],
    [24 * 60 * 60, "1 napja"],
    [49 * 60 * 60, "2 napja"],
  ] as const
  for (const [seconds, label] of cases) {
    const from = new Date(Date.parse(now) - seconds * 1000).toISOString()
    expect(waitingLabel(from, now), `${seconds} seconds`).toBe(label)
  }
})

it("normalizeText trims, lower-cases and removes accents", () => {
  expect(normalizeText("  Ár ")).toBe("ar")
})

it("filterReviews ignores a blank query, empty kinds and missing fields", () => {
  expect(filterReviews(state.reviews, { query: " \t" })).toEqual(state.reviews)
  expect(filterReviews(state.reviews, { kinds: [] })).toEqual(state.reviews)
  expect(filterReviews(state.reviews, { statuses: [] })).toEqual(state.reviews)
  expect(filterReviews(state.reviews, {})).toEqual(state.reviews)
})

it("filterReviews matches a title regardless of case and accents", () => {
  expect(filterReviews(state.reviews, { query: "armeret" })).toEqual([
    firstReview,
  ])
})

it("filterReviews matches a question regardless of case and accents", () => {
  expect(filterReviews(state.reviews, { query: "fenykep" })).toEqual([
    firstReview,
  ])
})

it("filterReviews matches a page regardless of case and accents", () => {
  expect(filterReviews(state.reviews, { query: "uzlet" })).toEqual([
    firstReview,
  ])
})

it("filterReviews matches an issue key regardless of case and accents", () => {
  expect(filterReviews(state.reviews, { query: "meret-1" })).toEqual([
    firstReview,
  ])
})

it("filterReviews matches a tag regardless of case and accents", () => {
  expect(filterReviews(state.reviews, { query: "kek" })).toEqual([firstReview])
})

it("filterReviews narrows the list by kind", () => {
  expect(filterReviews(state.reviews, { kinds: ["batch"] })).toEqual([
    secondReview,
  ])
})

it("filterReviews narrows the list by issue key", () => {
  expect(
    filterReviews(state.reviews, { issueKey: firstReview.issueKey })
  ).toEqual([firstReview])
})

it("filterReviews narrows the list by session ID", () => {
  expect(
    filterReviews(state.reviews, { sessionId: secondReview.sessionId })
  ).toEqual([secondReview])
})

it("filterReviews narrows the list by status", () => {
  expect(filterReviews(state.reviews, { statuses: ["waiting-user"] })).toEqual([
    firstReview,
  ])
})

it("filterReviews requires both conditions to match", () => {
  const sameTitle = { ...secondReview, title: firstReview.title }
  const sameStatus = { ...secondReview, status: firstReview.status }
  const reviews = [sameTitle, firstReview, sameStatus]
  expect(
    filterReviews(reviews, { query: "armeret", statuses: ["waiting-user"] })
  ).toEqual([firstReview])
})

it("filterReviews leaves the input array unchanged", () => {
  const reviews = [secondReview, firstReview]
  Object.freeze(reviews)
  expect(filterReviews(reviews, { kinds: ["single"] })).toEqual([firstReview])
  expect(reviews).toEqual([secondReview, firstReview])
})

it("sortReviews orders different ISO forms oldest first by instant", () => {
  expect(secondReview.createdAt < firstReview.createdAt).toBe(true)
  expect(sortReviews(state.reviews, "oldest")).toEqual([
    firstReview,
    secondReview,
  ])
})

it("sortReviews orders different ISO forms newest first by instant", () => {
  expect(sortReviews([firstReview, secondReview], "newest")).toEqual([
    secondReview,
    firstReview,
  ])
})

it("sortReviews returns a new array without changing the input", () => {
  const reviews = [secondReview, firstReview]
  Object.freeze(reviews)
  expect(sortReviews(reviews, "oldest")).not.toBe(reviews)
  expect(reviews).toEqual([secondReview, firstReview])
})

it("groupReviews groups by issue and uses the issue key and title as the label", () => {
  expect(groupReviews([firstReview], "issue", state)).toEqual([
    {
      key: issue.key,
      label: `${issue.key} ${issue.title}`,
      reviews: [firstReview],
    },
  ])
})

it("groupReviews groups by session and uses the session name as the label", () => {
  expect(groupReviews([firstReview], "session", state)).toEqual([
    { key: session.id, label: session.name, reviews: [firstReview] },
  ])
})

it("groupReviews groups by kind and uses kindLabel", () => {
  expect(groupReviews([firstReview], "kind", state)).toEqual([
    {
      key: firstReview.kind,
      label: kindLabel(firstReview.kind),
      reviews: [firstReview],
    },
  ])
})

it("groupReviews with none gives one group keyed all and an empty label", () => {
  expect(groupReviews(state.reviews, "none", state)).toEqual([
    { key: "all", label: "", reviews: state.reviews },
  ])
})

it("groupReviews uses the issue key as the label when the issue is missing", () => {
  expect(groupReviews([secondReview], "issue", state)).toEqual([
    {
      key: secondReview.issueKey,
      label: secondReview.issueKey,
      reviews: [secondReview],
    },
  ])
})

it("groupReviews uses the session key as the label when the session is missing", () => {
  expect(groupReviews([secondReview], "session", state)).toEqual([
    {
      key: secondReview.sessionId,
      label: secondReview.sessionId,
      reviews: [secondReview],
    },
  ])
})

it("groupReviews with no reviews gives an empty list", () => {
  expect(groupReviews([], "none", state)).toEqual([])
})

it("groupReviews returns groups in first-seen order and preserves order within a group", () => {
  const last = { ...secondReview, id: "last" }
  const groups = groupReviews([secondReview, firstReview, last], "issue", state)
  expect(groups.map(({ key }) => key)).toEqual([
    secondReview.issueKey,
    firstReview.issueKey,
  ])
  expect(groups[0].reviews).toEqual([secondReview, last])
})

it("waitingCount counts only reviews waiting for the user", () => {
  const reviews: Review[] = [
    firstReview,
    secondReview,
    { ...firstReview, id: "agent", status: "waiting-agent" },
    { ...firstReview, id: "superseded", status: "superseded" },
  ]
  expect(waitingCount({ ...state, reviews })).toBe(1)
})

const oldest = {
  ...firstReview,
  id: "oldest",
  createdAt: "2026-12-11T11:00:00Z",
}
const newest = {
  ...firstReview,
  id: "newest",
  createdAt: "2026-12-11T13:00:00Z",
}
const waitingState = {
  ...state,
  reviews: [newest, secondReview, firstReview, oldest],
}

it("neighbourWaitingIds gives the oldest waiting review a next ID and no prev", () => {
  expect(neighbourWaitingIds(waitingState, oldest.id)).toStrictEqual({
    index: 0,
    total: 3,
    next: firstReview.id,
  })
})

it("neighbourWaitingIds gives the newest waiting review a prev ID and no next", () => {
  expect(neighbourWaitingIds(waitingState, newest.id)).toStrictEqual({
    index: 2,
    total: 3,
    prev: firstReview.id,
  })
})

it("neighbourWaitingIds gives a middle waiting review both neighbours", () => {
  expect(neighbourWaitingIds(waitingState, firstReview.id)).toStrictEqual({
    index: 1,
    total: 3,
    prev: oldest.id,
    next: newest.id,
  })
})

it("neighbourWaitingIds gives a non-waiting ID index -1 and the oldest as next", () => {
  expect(neighbourWaitingIds(waitingState, secondReview.id)).toStrictEqual({
    index: -1,
    total: 3,
    next: oldest.id,
  })
})

it("neighbourWaitingIds on an empty list gives index -1, total 0 and neither neighbour", () => {
  expect(
    neighbourWaitingIds({ ...state, reviews: [] }, firstReview.id)
  ).toStrictEqual({
    index: -1,
    total: 0,
  })
})

it("widthMismatch is true when the measured width differs", () => {
  expect(widthMismatch({ ...shot, measuredWidth: 400 })).toBe(true)
})

it("widthMismatch is false when the measured width matches", () => {
  expect(widthMismatch(shot)).toBe(false)
})

it("batchProgress counts ok, change and open frames", () => {
  expect(
    batchProgress({
      ...secondReview,
      frames: [
        { id: "ok", page: "Kezdőlap", shot, verdict: "ok" },
        { id: "change", page: "Kezdőlap", shot, verdict: "change" },
        { id: "open", page: "Kezdőlap", shot },
      ],
    })
  ).toEqual({ total: 3, ok: 1, change: 1, open: 1 })
})

it("filterDecisions matches a decision ID", () => {
  expect(filterDecisions(state.decisions, { query: "d-0042" })).toEqual([
    decision,
  ])
})

it("filterDecisions matches a review title", () => {
  expect(filterDecisions(state.decisions, { query: "armeret" })).toEqual([
    decision,
  ])
})

it("filterDecisions matches an option label", () => {
  expect(filterDecisions(state.decisions, { query: "uj valtozat" })).toEqual([
    decision,
  ])
})

it("filterDecisions matches a note", () => {
  expect(filterDecisions(state.decisions, { query: "jovahagyva" })).toEqual([
    decision,
  ])
})

it("filterDecisions narrows the list by issue key", () => {
  expect(
    filterDecisions(state.decisions, { issueKey: decision.issueKey })
  ).toEqual([decision])
})

it("filterDecisions narrows the list by outcome", () => {
  expect(filterDecisions(state.decisions, { outcome: "rejected" })).toEqual([
    otherDecision,
  ])
})

it("searchAll gives two empty arrays for a blank query", () => {
  expect(searchAll(state, " \n")).toEqual({ reviews: [], decisions: [] })
})

it("searchAll returns matching reviews and decisions", () => {
  expect(searchAll(state, " armeret ")).toEqual({
    reviews: [firstReview],
    decisions: [decision],
  })
})

it("wordDiff gives one same part for identical texts", () => {
  expect(wordDiff("egy két", "egy két")).toEqual([
    { type: "same", text: "egy két" },
  ])
})

it("wordDiff puts the removed word before its replacement", () => {
  expect(wordDiff("egy régi szó", "egy új szó")).toEqual([
    { type: "same", text: "egy" },
    { type: "removed", text: "régi" },
    { type: "added", text: "új" },
    { type: "same", text: "szó" },
  ])
})

it("wordDiff gives same then added for a sentence appended at the end", () => {
  expect(wordDiff("Egy mondat.", "Egy mondat. Másik mondat.")).toEqual([
    { type: "same", text: "Egy mondat." },
    { type: "added", text: "Másik mondat." },
  ])
})

it("wordDiff with empty before gives one added part", () => {
  expect(wordDiff("", "egy mondat")).toEqual([
    { type: "added", text: "egy mondat" },
  ])
})

it("wordDiff with empty after gives one removed part", () => {
  expect(wordDiff("egy mondat", "")).toEqual([
    { type: "removed", text: "egy mondat" },
  ])
})

it("wordDiff with both inputs empty gives no parts", () => {
  expect(wordDiff("", "")).toEqual([])
})

it("wordDiff treats case and punctuation as differences", () => {
  expect(wordDiff("Díj.", "díj")).toEqual([
    { type: "removed", text: "Díj." },
    { type: "added", text: "díj" },
  ])
  expect(wordDiff("Díj", "díj")).toEqual([
    { type: "removed", text: "Díj" },
    { type: "added", text: "díj" },
  ])
  expect(wordDiff("díj.", "díj")).toEqual([
    { type: "removed", text: "díj." },
    { type: "added", text: "díj" },
  ])
})

it("wordDiff ignores runs of whitespace and line breaks between words", () => {
  expect(wordDiff("  egy \t két \n szó ", "egy két szó")).toEqual([
    { type: "same", text: "egy két szó" },
  ])
})

it("issueAfterClick clears the chosen issue only on the waiting list", () => {
  expect(issueAfterClick("SHOP-101", "SHOP-101", true)).toBeUndefined()
  expect(issueAfterClick("SHOP-101", "SHOP-101", false)).toBe("SHOP-101")
})

it("issueAfterClick chooses another issue from any screen", () => {
  expect(issueAfterClick(undefined, "SHOP-101", true)).toBe("SHOP-101")
  expect(issueAfterClick("SHOP-102", "SHOP-101", true)).toBe("SHOP-101")
  expect(issueAfterClick("SHOP-102", "SHOP-101", false)).toBe("SHOP-101")
})

it("menuTooltip gives a tooltip only to the sidebar collapsed to icons", () => {
  expect(menuTooltip("collapsed", "Várakozók")).toBe("Várakozók")
  expect(menuTooltip("expanded", "Várakozók")).toBeUndefined()
})
