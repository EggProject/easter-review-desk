import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Review } from "@easter-review-desk/domain-schemas/review"
import {
  InboxBadges,
  InboxBadgesEvents
} from "../src/inbox-badges.ts"
import type { InboxBadgesLabels } from "../src/inbox-badges.ts"

const shot = {
  id: "shot-1",
  src: "/media/shot-1.png",
  width: 800,
  measuredWidth: 800,
  height: 600,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
}

const roundOne = {
  n: 1,
  at: "2026-01-01T00:00:00.000Z",
  summary: "First pass"
}

const roundTwo = {
  n: 2,
  at: "2026-01-01T01:00:00.000Z",
  summary: "Second pass"
}

interface ReviewOverrides {
  readonly issueKey?: string
  readonly sessionId?: string
  readonly status?: Review["status"]
  readonly rounds?: Review["rounds"]
  readonly measuredWidth?: number
}

const makeReview = (overrides: ReviewOverrides = {}): Review => ({
  id: "review-1",
  kind: "single",
  title: "Check the picture",
  question: "Is the layout right?",
  issueKey: overrides.issueKey ?? "#139",
  sessionId: overrides.sessionId ?? "session-139",
  page: "review",
  tags: [],
  status: overrides.status ?? "waiting-user",
  createdAt: "2026-01-01T00:00:00.000Z",
  rounds: overrides.rounds ?? [],
  options: [],
  markers: [],
  comments: [],
  sides: [
    {
      id: "a",
      label: "Result",
      shots: [
        {
          ...shot,
          measuredWidth: overrides.measuredWidth ?? shot.measuredWidth
        }
      ]
    }
  ]
})

const labelsFor = (
  round?: string,
  status = "Waiting for the agent"
): InboxBadgesLabels => ({
  kind: "Single image",
  filterIssue: "Filter by issue: #139",
  filterSession: "Filter by session: session-139",
  waiting: "5 minutes ago",
  ...(round === undefined ? {} : { round }),
  status,
  mismatch: "Width mismatch"
})

const row = Locator.className("review-desk-inbox-badges")

describe("InboxBadges", () => {
  it.effect("renders the static badges in order and hides the absent states", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(InboxBadges, {
        review: makeReview({ rounds: [roundOne] }),
        labels: labelsFor()
      })

      yield* play.expect(row).toExist()
      yield* play.expect(Locator.attr("data-slot", "badge")).toHaveCount(4)
      yield* play.expect(Locator.attr("data-variant", "secondary")).toHaveCount(1)
      yield* play.expect(Locator.attr("data-variant", "secondary"))
        .toHaveText("Single image")
      yield* play.expect(Locator.attr("data-variant", "outline")).toHaveCount(3)
      for (const text of ["#139", "session-139", "5 minutes ago"]) {
        yield* play.expect(Locator.text(text)).toExist()
      }
      yield* play.expect(Locator.text("Round 2")).toHaveCount(0)
      yield* play.expect(Locator.text("Waiting for the agent")).toHaveCount(0)
      yield* play.expect(Locator.text("Width mismatch")).toHaveCount(0)
      yield* play.expect(HtmlLocator.role("button")).toHaveCount(0)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the round, status and mismatch badges when they apply", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(InboxBadges, {
        review: makeReview({
          status: "waiting-agent",
          rounds: [roundOne, roundTwo],
          measuredWidth: 1024
        }),
        labels: labelsFor("Round 2")
      })

      yield* play.expect(Locator.attr("data-slot", "badge")).toHaveCount(7)
      yield* play.expect(Locator.attr("data-variant", "outline")).toHaveCount(4)
      yield* play.expect(Locator.attr("data-variant", "secondary")).toHaveCount(2)
      yield* play.expect(Locator.attr("data-variant", "destructive"))
        .toHaveText("Width mismatch")
      for (
        const text of [
          "Round 2",
          "Waiting for the agent",
          "Width mismatch"
        ]
      ) {
        yield* play.expect(Locator.text(text)).toExist()
      }
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("hides the round badge without a round label and shows decided status", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(InboxBadges, {
        review: makeReview({
          status: "decided",
          rounds: [roundOne, roundTwo]
        }),
        labels: labelsFor(undefined, "Decided")
      })

      yield* play.expect(Locator.text("Round 2")).toHaveCount(0)
      yield* play.expect(Locator.attr("data-variant", "secondary")).toHaveCount(2)
      yield* play.expect(Locator.text("Decided")).toExist()
      yield* play.expect(Locator.attr("data-variant", "destructive")).toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("makes only the issue and session badges interactive and reports their filters", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(InboxBadges, {
        review: makeReview(),
        labels: labelsFor(),
        interactive: true
      })

      const issue = HtmlLocator.role("button", {
        name: "Filter by issue: #139"
      })
      const session = HtmlLocator.role("button", {
        name: "Filter by session: session-139"
      })
      yield* play.expect(HtmlLocator.role("button")).toHaveCount(2)
      yield* play.expect(issue).toHaveAttributes({
        type: "button",
        class: "review-desk-badge review-desk-inbox-badges-filter",
        "data-slot": "badge",
        "data-variant": "outline"
      })
      yield* play.expect(issue).toHaveText("#139")
      yield* play.expect(session).toHaveText("session-139")

      yield* play.click(issue)
      yield* play.click(session)
      expect(play.root.emitted).toStrictEqual([
        InboxBadgesEvents.RequestedIssueFilter({ issueKey: "#139" }),
        InboxBadgesEvents.RequestedSessionFilter({ sessionId: "session-139" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
