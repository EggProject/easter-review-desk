import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Review } from "@easter-review-desk/domain-schemas/review"
import type { InboxBadgesLabels } from "@easter-review-desk/ui-inbox-badges/inbox-badges"
import {
  InboxPreview,
  InboxPreviewEvents
} from "../src/inbox-preview.ts"
import type {
  InboxPreviewLabels,
  InboxPreviewScreenshot
} from "../src/inbox-preview.ts"

const badges: InboxBadgesLabels = {
  kind: "Single image",
  filterIssue: "Filter by issue: #139",
  filterSession: "Filter by session: session-139",
  waiting: "5 minutes ago",
  status: "Waiting for the agent",
  mismatch: "Width mismatch"
}

const labels: InboxPreviewLabels = {
  preview: "Preview",
  options: "Options",
  recommended: "Recommended",
  latestNote: "Latest note",
  open: "Open",
  enter: "Enter",
  badges
}

const screenshots: ReadonlyArray<InboxPreviewScreenshot> = [
  {
    id: "shot-1",
    src: "/media/shot-1.png",
    alt: "Preview at 800 pixels"
  },
  {
    id: "shot-2",
    src: "/media/shot-2.png",
    alt: "Detail at 800 pixels"
  }
]

interface ReviewOverrides {
  readonly title?: string
  readonly question?: string
  readonly options?: Review["options"]
  readonly comments?: Review["comments"]
}

const makeReview = (overrides: ReviewOverrides = {}): Review => ({
  id: "review-1",
  kind: "single",
  title: overrides.title ?? "Inbox preview",
  question: overrides.question ?? "Is the result right?",
  issueKey: "#139",
  sessionId: "session-139",
  page: "review",
  tags: [],
  status: "waiting-user",
  createdAt: "2026-01-01T00:00:00.000Z",
  rounds: [],
  options: overrides.options ?? [
    {
      id: "option-1",
      label: "Accept",
      description: "Looks good",
      recommended: true
    },
    {
      id: "option-2",
      label: "Reject",
      description: "Needs work",
      recommended: false
    }
  ],
  markers: [],
  comments: overrides.comments ?? [
    {
      id: "comment-1",
      author: "agent",
      text: "First line\nSecond line",
      at: "2026-01-01T00:00:00.000Z"
    }
  ],
  sides: [
    {
      id: "a",
      label: "Result",
      shots: [
        {
          id: "shot-a",
          src: "/media/shot-a.png",
          width: 800,
          measuredWidth: 800,
          height: 600,
          capturedAt: "2026-01-01T00:00:00.000Z",
          commit: "abc1234"
        }
      ]
    }
  ]
})

describe("InboxPreview", () => {
  it.effect("renders the selected review and reports its open and filter intents", () =>
    Effect.gen(function*() {
      const review = makeReview()
      const play = yield* HtmlPlay.make(InboxPreview, {
        review,
        labels,
        screenshots,
        latestWaiting: "2 minutes ago"
      })

      yield* play.expect(Locator.className("review-desk-inbox-preview"))
        .toHaveAttribute("aria-label", labels.preview)
      yield* play.expect(Locator.attr("data-slot", "scroll-area")).toExist()
      yield* play.expect(Locator.attr("data-slot", "scroll-area-content"))
        .toExist()

      yield* play.expect(Locator.text(review.title)).toExist()
      yield* play.expect(Locator.text("Single image")).toExist()
      yield* play.expect(Locator.text(badges.waiting)).toExist()
      yield* play.expect(Locator.text(review.question)).toExist()

      const issueBadge = HtmlLocator.role("button", {
        name: badges.filterIssue
      })
      const sessionBadge = HtmlLocator.role("button", {
        name: badges.filterSession
      })
      yield* play.expect(issueBadge).toHaveText("#139")
      yield* play.expect(sessionBadge).toHaveText("session-139")

      yield* play.expect(HtmlLocator.role("img")).toHaveCount(2)
      for (const screenshot of screenshots) {
        const image = HtmlLocator.role("img", { name: screenshot.alt })
        yield* play.expect(image).toHaveAttributes({
          src: screenshot.src,
          class: "review-desk-inbox-preview-screenshot"
        })
      }

      const options = HtmlLocator.role("group", { name: labels.options })
      yield* play.expect(options).toExist()
      yield* play.expect(Locator.attr("data-slot", "item")).toHaveCount(2)
      for (const item of play.root.all(Locator.attr("data-slot", "item"))) {
        expect(item.attrs?.role).toBeUndefined()
      }
      yield* play.expect(HtmlLocator.role("listitem")).toHaveCount(0)
      for (const option of review.options) {
        yield* play.expect(Locator.text(option.label)).toExist()
        yield* play.expect(Locator.text(option.description)).toExist()
      }
      yield* play.expect(
        Locator.and(
          Locator.attr("data-variant", "secondary"),
          Locator.text(labels.recommended)
        )
      ).toHaveAttributes({
        "data-slot": "badge",
        class: "review-desk-badge"
      })
      yield* play.expect(Locator.text(labels.recommended)).toHaveCount(1)

      yield* play.expect(Locator.text(labels.latestNote)).toExist()
      const note = play.root.get(Locator.className("review-desk-inbox-preview-note"))
      expect(Locator.textOf(note)).toBe("First line\nSecond line")
      yield* play.expect(Locator.text("2 minutes ago")).toExist()

      const openButton = Locator.className("review-desk-inbox-preview-open")
      yield* play.expect(openButton).toExist()
      const keyHint = Locator.attr("data-slot", "kbd")
      yield* play.expect(keyHint).toHaveAttributes({
        class: "review-desk-kbd review-desk-inbox-preview-open-key",
        "data-icon": "inline-end"
      })
      yield* play.expect(
        Locator.inside(keyHint, Locator.attr("aria-hidden", "true"))
      ).toHaveText("⏎")
      yield* play.expect(
        Locator.inside(
          keyHint,
          Locator.className("review-desk-inbox-preview-sr-only")
        )
      ).toHaveText(labels.enter)

      yield* play.click(issueBadge)
      yield* play.click(sessionBadge)
      yield* play.click(openButton)

      expect(play.root.emitted).toStrictEqual([
        InboxPreviewEvents.RequestedIssueFilter({ issueKey: "#139" }),
        InboxPreviewEvents.RequestedSessionFilter({
          sessionId: "session-139"
        }),
        InboxPreviewEvents.RequestedOpenReview({ reviewId: "review-1" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("hides the screenshots, options and latest note when they are absent", () =>
    Effect.gen(function*() {
      const review = makeReview({
        title: "Minimal review",
        question: "Anything else?",
        options: [],
        comments: []
      })
      const play = yield* HtmlPlay.make(InboxPreview, {
        review,
        labels,
        screenshots: []
      })

      yield* play.expect(Locator.className("review-desk-inbox-preview-screenshots"))
        .toHaveCount(0)
      yield* play.expect(Locator.className("review-desk-inbox-preview-latest"))
        .toHaveCount(0)
      yield* play.expect(Locator.text(labels.latestNote)).toHaveCount(0)
      yield* play.expect(Locator.attr("data-slot", "item")).toHaveCount(0)
      yield* play.expect(HtmlLocator.role("img")).toHaveCount(0)
      yield* play.expect(Locator.text(review.title)).toExist()
      yield* play.expect(Locator.text(review.question)).toExist()
      yield* play.expect(
        HtmlLocator.role("group", { name: labels.options })
      ).toHaveCount(0)

      yield* play.click(Locator.className("review-desk-inbox-preview-open"))
      expect(play.root.emitted).toStrictEqual([
        InboxPreviewEvents.RequestedOpenReview({ reviewId: "review-1" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows only the newest comment and leaves out the waiting line when none is supplied", () =>
    Effect.gen(function*() {
      const review = makeReview({
        comments: [
          {
            id: "comment-1",
            author: "user",
            text: "Older note",
            at: "2026-01-01T00:00:00.000Z"
          },
          {
            id: "comment-2",
            author: "agent",
            text: "Newest note",
            at: "2026-01-01T01:00:00.000Z"
          }
        ]
      })
      const play = yield* HtmlPlay.make(InboxPreview, {
        review,
        labels,
        screenshots: []
      })

      yield* play.expect(Locator.text(labels.latestNote)).toExist()
      yield* play.expect(Locator.className("review-desk-inbox-preview-note"))
        .toHaveText("Newest note")
      yield* play.expect(Locator.text("Older note")).toHaveCount(0)
      yield* play.expect(Locator.className("review-desk-inbox-preview-waiting"))
        .toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
