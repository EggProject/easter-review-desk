import { expect, it } from "vitest"
import { initialDeskState } from "./sample-data"
import {
  assignmentLabel,
  submissionGroups,
  unassignedCount,
} from "./submission-view"

const state = initialDeskState()

it("splits partial and full assignments and sorts both groups newest first", () => {
  const [one, two, three] = state.submissions
  const items = [
    { ...one, sentAt: "2026-01-01T00:00:00Z" },
    { ...two, sentAt: "2026-01-03T00:00:00Z" },
    { ...three, id: "older", sentAt: "2026-01-01T00:00:00Z" },
    {
      ...three,
      id: "session",
      issueKey: undefined,
      sentAt: "2026-01-02T00:00:00Z",
    },
    {
      ...three,
      id: "issue",
      sessionId: undefined,
      sentAt: "2026-01-03T00:00:00Z",
    },
  ]
  const groups = submissionGroups(items)
  expect(groups.unassigned.map((item) => item.id)).toEqual([two.id, one.id])
  expect(groups.assigned.map((item) => item.id)).toEqual([
    "issue",
    "session",
    "older",
  ])
  expect(unassignedCount({ ...state, submissions: items })).toBe(2)
  expect(items[0].id).toBe(one.id)
})

it("labels either or both assignment targets", () => {
  const sessionId = state.sessions[0].id
  const issueKey = state.issues[0].key
  const session = state.sessions[0].name
  const issue = `${issueKey} · ${state.issues[0].title}`
  expect(assignmentLabel(state, { sessionId, issueKey })).toBe(
    `${session}, ${issue}`
  )
  expect(assignmentLabel(state, { sessionId })).toBe(session)
  expect(assignmentLabel(state, { issueKey })).toBe(issue)
})
