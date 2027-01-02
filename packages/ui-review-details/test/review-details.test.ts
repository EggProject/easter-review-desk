import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import {
  ReviewCommentEntry,
  ReviewComments,
  ReviewCommentsEvents,
  ReviewDetailsPopup,
  ReviewFacts,
  ReviewFactsProps,
  ReviewRounds,
  ReviewRoundsProps,
  commentEntriesInOrder,
  roundEntriesInOrder
} from "../src/review-details.ts"
import type {
  ReviewAuthorLabels,
  ReviewCommentsLabels,
  ReviewFactsLabels,
  ReviewRoundEntry,
  ReviewRoundsLabels
} from "../src/review-details.ts"

const authorLabels: ReviewAuthorLabels = {
  agent: "Agent",
  user: "You",
  initials: "YOU"
}

const commentLabels: ReviewCommentsLabels = {
  addComment: "Add a comment",
  commentScope: "Where the comment appears",
  commentHint: "The comment is visible to the agent on the review.",
  send: "Send",
  author: authorLabels
}

const roundsLabels: ReviewRoundsLabels = {
  decided: "Decided",
  author: authorLabels
}

const factsLabels: ReviewFactsLabels = {
  issue: "Issue",
  session: "Session",
  page: "Page",
  tags: "Tags",
  received: "Received"
}

const commentFirst: ReviewCommentEntry = {
  id: "comment-1",
  author: "agent",
  text: "Check the heading\nand contrast",
  at: "2026-01-01T08:00:00.000Z",
  waiting: "Two days ago"
}

const commentSecond: ReviewCommentEntry = {
  id: "comment-2",
  author: "user",
  text: "Updated copy",
  at: "2026-01-02T08:00:00.000Z",
  waiting: "One day ago"
}

const commentThird: ReviewCommentEntry = {
  id: "comment-3",
  author: "agent",
  text: "Looks good",
  at: "2026-01-03T08:00:00.000Z",
  waiting: "5 minutes ago"
}

const roundFirst: ReviewRoundEntry = {
  n: 1,
  title: "Round 1",
  sent: "Agent sent 2 days ago",
  summary: "First summary\nsecond line",
  decision: {
    label: "Changes requested",
    notes: ["Tighten spacing", "Fix copy"]
  }
}

const roundSecond: ReviewRoundEntry = {
  n: 2,
  title: "Round 2",
  sent: "Agent sent one day ago",
  summary: "Second summary",
  decision: {
    label: "Accepted",
    notes: []
  }
}

const roundOpen: ReviewRoundEntry = {
  n: 3,
  title: "Round 3",
  sent: "Agent sent 5 minutes ago",
  summary: "Third summary"
}

const CommentHarnessMessage = UiSchema.TaggedEnum({
  Edited: { text: Schema.String },
  Submitted: { text: Schema.String }
})

const CommentHarnessEvents = UiSchema.TaggedEnum({
  ChangedComment: { text: Schema.String },
  RequestedComment: { text: Schema.String }
})

const CommentHarnessProps = Schema.Struct({
  comments: Schema.Array(ReviewCommentEntry),
  sending: Schema.optional(Schema.Boolean),
  popup: Schema.optional(ReviewDetailsPopup),
  clearOnRequest: Schema.optional(Schema.Boolean)
})
type CommentHarnessProps = typeof CommentHarnessProps.Type

const CommentHarness = Html.component({
  name: "ReviewCommentsHarness",
  props: CommentHarnessProps,
  model: Schema.Struct({ text: Schema.String }),
  message: CommentHarnessMessage,
  events: CommentHarnessEvents
}).make({
  init: () => ({ text: "" }),
  update: {
    Edited: ($, { text }) =>
      $.evolve({ text }).emit(CommentHarnessEvents.ChangedComment({ text })),
    Submitted: ($, { text }) => {
      const event = CommentHarnessEvents.RequestedComment({ text })
      return $.props.clearOnRequest === true
        ? $.evolve({ text: "" }).emit(event)
        : $.emit(event)
    }
  },
  view: (h, model) =>
    ReviewComments(h, {
      props: {
        comments: h.props.comments,
        labels: commentLabels,
        text: model.text,
        ...(h.props.sending === undefined ? {} : { sending: h.props.sending }),
        ...(h.props.popup === undefined ? {} : { popup: h.props.popup })
      },
      onEmit: {
        ChangedComment: ({ text }) => CommentHarnessMessage.Edited({ text }),
        RequestedComment: ({ text }) =>
          CommentHarnessMessage.Submitted({ text })
      }
    })
})

interface CommentPropsInput {
  readonly sending?: boolean
  readonly popup?: ReviewDetailsPopup
  readonly clearOnRequest?: boolean
}

const commentProps = (
  comments: ReadonlyArray<ReviewCommentEntry>,
  extra: CommentPropsInput = {}
): CommentHarnessProps => ({
  comments,
  ...(extra.sending === undefined ? {} : { sending: extra.sending }),
  ...(extra.popup === undefined ? {} : { popup: extra.popup }),
  ...(extra.clearOnRequest === undefined
    ? {}
    : { clearOnRequest: extra.clearOnRequest })
})

const StaticMessage = UiSchema.TaggedEnum({ Noop: {} })

const RoundsHarness = Html.component({
  name: "ReviewRoundsHarness",
  props: ReviewRoundsProps,
  model: Schema.Null,
  message: StaticMessage
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => ReviewRounds(h, h.props)
})

const FactsHarness = Html.component({
  name: "ReviewFactsHarness",
  props: ReviewFactsProps,
  model: Schema.Null,
  message: StaticMessage
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => ReviewFacts(h, h.props)
})

interface FactsInput {
  readonly issueKey: string
  readonly issueTitle?: string
  readonly sessionId: string
  readonly page: string
  readonly tags: ReadonlyArray<string>
  readonly received: string
}

const factsProps = (input: FactsInput): ReviewFactsProps => ({
  issueKey: input.issueKey,
  ...(input.issueTitle === undefined ? {} : { issueTitle: input.issueTitle }),
  sessionId: input.sessionId,
  page: input.page,
  tags: input.tags,
  received: input.received,
  labels: factsLabels
})

const fullFacts: FactsInput = {
  issueKey: "SHOP-101",
  issueTitle: "Card layout",
  sessionId: "session-134",
  page: "Checkout",
  tags: ["mobile", "cart"],
  received: "25 minutes ago"
}

const commentsList = Locator.and(
  Locator.className("review-desk-review-details-comments-list"),
  Locator.attr("role", "list")
)
const roundsList = Locator.and(
  Locator.className("review-desk-review-details-rounds"),
  Locator.attr("role", "list")
)
const factsList = Locator.className("review-desk-review-details-facts")
const notesField = HtmlLocator.role("textbox", {
  name: commentLabels.addComment
})
const sendButton = HtmlLocator.role("button", { name: commentLabels.send })
const infoButton = HtmlLocator.role("button", {
  name: commentLabels.commentScope
})
const tooltipPopup = Locator.attr("data-slot", "tooltip-content")
const changedComment = (text: string) =>
  CommentHarnessEvents.ChangedComment({ text })
const requestedComment = (text: string) =>
  CommentHarnessEvents.RequestedComment({ text })

describe("ReviewComments", () => {
  it.effect("renders the comments oldest first with author avatars and texts", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        CommentHarness,
        commentProps([commentThird, commentFirst, commentSecond])
      )

      yield* play.expect(commentsList).toExist()
      yield* play.expect(
        Locator.inside(commentsList, Locator.attr("data-slot", "item"))
      ).toHaveCount(3)
      yield* play.expect(
        Locator.inside(commentsList, Locator.attr("role", "listitem"))
      ).toHaveCount(3)
      yield* play.expect(
        Locator.and(
          Locator.inside(commentsList, Locator.attr("data-slot", "item")),
          Locator.attr("data-variant", "outline")
        )
      ).toHaveCount(3)
      yield* play.expect(
        Locator.and(
          Locator.inside(commentsList, Locator.attr("data-slot", "item")),
          Locator.attr("data-size", "sm")
        )
      ).toHaveCount(3)
      yield* play.expect(
        Locator.inside(commentsList, Locator.attr("data-slot", "item-title"))
      ).toHaveCount(3)

      const items = play.root.all(
        Locator.inside(commentsList, Locator.attr("data-slot", "item"))
      )
      expect(items).toHaveLength(3)
      for (const item of items) {
        expect(item._tag).toBe("Element")
        if (item._tag !== "Element") continue
        expect(item.attrs["data-variant"]).toBe("outline")
        expect(item.attrs["data-size"]).toBe("sm")
        expect(item.attrs["role"]).toBe("listitem")
      }

      const text = play.root.text()
      const firstAt = text.indexOf(commentFirst.waiting)
      const secondAt = text.indexOf(commentSecond.waiting)
      const thirdAt = text.indexOf(commentThird.waiting)
      expect(firstAt).toBeGreaterThanOrEqual(0)
      expect(secondAt).toBeGreaterThan(firstAt)
      expect(thirdAt).toBeGreaterThan(secondAt)
      expect(text.indexOf(commentFirst.text)).toBeGreaterThan(firstAt)
      expect(text.indexOf(commentFirst.text)).toBeLessThan(secondAt)
      yield* play.expect(Locator.text("Check the heading\nand contrast"))
        .toExist()
      yield* play.expect(Locator.text("Updated copy")).toExist()
      yield* play.expect(Locator.text("Looks good")).toExist()

      yield* play.expect(
        Locator.and(
          Locator.attr("data-slot", "avatar-fallback"),
          Locator.attr(
            "class",
            /review-desk-review-details-agent-avatar/u
          )
        )
      ).toHaveCount(2)
      const bots = play.root.all(
        Locator.attr("class", /lucide lucide-bot/u)
      )
      expect(bots).toHaveLength(2)
      for (const bot of bots) {
        expect(bot._tag).toBe("Element")
        if (bot._tag !== "Element") continue
        expect(bot.attrs["viewBox"]).toBe("0 0 24 24")
        expect(bot.attrs["aria-hidden"]).toBe("true")
        expect(bot.attrs["stroke"]).toBe("currentColor")
      }
      yield* play.expect(
        Locator.and(
          Locator.attr("data-slot", "avatar-fallback"),
          Locator.text(authorLabels.initials)
        )
      ).toHaveCount(1)
      const userFallback = play.root.get(
        Locator.and(
          Locator.attr("data-slot", "avatar-fallback"),
          Locator.text(authorLabels.initials)
        )
      )
      expect(userFallback._tag).toBe("Element")
      if (userFallback._tag === "Element") {
        expect(userFallback.attrs["aria-hidden"]).toBe("true")
        expect(userFallback.attrs["class"]).not.toContain(
          "review-desk-review-details-agent-avatar"
        )
      }
      const srOnly = Locator.className(
        "review-desk-review-details-sr-only"
      )
      yield* play.expect(srOnly).toHaveCount(3)
      yield* play.expect(
        Locator.and(srOnly, Locator.text(authorLabels.agent))
      ).toHaveCount(2)
      yield* play.expect(
        Locator.and(srOnly, Locator.text(authorLabels.user))
      ).toHaveCount(1)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders the comment form, label wiring and the hint tooltip", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        CommentHarness,
        commentProps([commentFirst], {
          popup: { sideOffset: 8, alignOffset: 2 }
        })
      )

      yield* play.expect(notesField).toBeEnabled()
      yield* play.expect(notesField).toHaveValue("")
      yield* play.expect(sendButton).toBeDisabled()
      yield* play.expect(sendButton).toHaveAttributes({
        type: "submit",
        "data-variant": "default"
      })
      yield* play.expect(sendButton).toHaveAttribute("data-disabled")
      yield* play.expect(
        Locator.and(
          Locator.tag("form"),
          Locator.className("review-desk-review-details-comment-form")
        )
      ).toExist()
      yield* play.expect(Locator.attr("data-slot", "field"))
        .toHaveAttribute("data-disabled", false)

      const label = play.root.get(
        Locator.attr("data-slot", "field-label")
      )
      const field = play.root.get(notesField)
      expect(label._tag).toBe("Element")
      if (label._tag === "Element" && field._tag === "Element") {
        expect(label.attrs["for"]).toBeDefined()
        expect(field.attrs["id"]).toBeDefined()
        expect(label.attrs["for"]).toBe(field.attrs["id"])
      }

      yield* play.expect(infoButton).toExist()
      const info = play.root.get(infoButton)
      expect(info._tag).toBe("Element")
      if (info._tag === "Element") {
        expect(info.attrs["type"]).toBe("button")
        expect(info.attrs["data-variant"]).toBe("ghost")
        expect(info.attrs["data-size"]).toBe("icon-xs")
        expect(info.attrs["class"]).toContain(
          "review-desk-review-details-info-button"
        )
      }
      const icon = play.root.get(
        Locator.and(
          Locator.inside(infoButton, Locator.tag("svg")),
          Locator.attr("data-icon", "inline-start")
        )
      )
      expect(icon._tag).toBe("Element")
      if (icon._tag === "Element") {
        expect(icon.attrs["class"]).toContain("lucide-info")
        expect(icon.attrs["aria-hidden"]).toBe("true")
      }
      yield* play.expect(infoButton).toHaveAttribute("aria-describedby")
      const popup = play.root.get(tooltipPopup)
      expect(popup._tag).toBe("Element")
      if (popup._tag === "Element" && info._tag === "Element") {
        expect(popup.attrs["role"]).toBe("tooltip")
        expect(popup.attrs["id"]).toBeDefined()
        expect(info.attrs["aria-describedby"]).toBe(popup.attrs["id"])
      }
      yield* play.expect(tooltipPopup).toHaveText(commentLabels.commentHint)
      yield* play.expect(tooltipPopup).toHaveAttribute("data-closed")
      yield* play.expect(tooltipPopup).toHaveAttribute("data-open", false)
      yield* play.expect(
        Locator.attr("data-slot", "tooltip-arrow")
      ).toExist()

      yield* play.focus(infoButton)
      yield* play.expect(tooltipPopup).toHaveAttribute("data-open")
      yield* play.expect(tooltipPopup).toHaveAttribute("data-closed", false)
      yield* play.blur(infoButton)
      yield* play.expect(tooltipPopup).toHaveAttribute("data-closed")
      yield* play.expect(tooltipPopup).toHaveAttribute("data-open", false)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("emits text edits and submits trimmed comments without clearing the text by itself", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        CommentHarness,
        commentProps([])
      )

      yield* play.expect(
        Locator.inside(commentsList, Locator.attr("data-slot", "item"))
      ).toHaveCount(0)
      yield* play.expect(sendButton).toBeDisabled()
      yield* play.submit(notesField)
      yield* play.expectIgnored()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.type(notesField, "   ")
      yield* play.expect(notesField).toHaveValue("   ")
      yield* play.expect(sendButton).toBeDisabled()
      yield* play.submit(notesField)
      yield* play.expectIgnored()

      yield* play.type(notesField, "  New comment  ")
      yield* play.expect(notesField).toHaveValue("  New comment  ")
      yield* play.expect(sendButton).toBeEnabled()
      yield* play.click(sendButton)
      yield* play.expect(notesField).toHaveValue("  New comment  ")
      yield* play.expect(sendButton).toBeEnabled()

      yield* play.submit(notesField)
      yield* play.expect(notesField).toHaveValue("  New comment  ")

      expect(play.root.emitted).toStrictEqual([
        changedComment("   "),
        changedComment("  New comment  "),
        requestedComment("New comment"),
        requestedComment("New comment")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("clears the field and disables Send when the parent clears the text after a successful send", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        CommentHarness,
        commentProps([], { clearOnRequest: true })
      )

      yield* play.type(notesField, "  Ship it  ")
      yield* play.expect(sendButton).toBeEnabled()
      yield* play.click(sendButton)

      yield* play.expect(notesField).toHaveValue("")
      yield* play.expect(sendButton).toBeDisabled()
      expect(play.root.emitted).toStrictEqual([
        changedComment("  Ship it  "),
        requestedComment("Ship it")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("locks the field and Send while sending and refocuses the field when sending ends", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        CommentHarness,
        commentProps([])
      )

      yield* play.type(notesField, "Retry me")
      expect(play.root.emitted).toStrictEqual([
        changedComment("Retry me")
      ])

      play.root.setProps(commentProps([], { sending: true }))
      yield* play.expect(notesField).toBeDisabled()
      yield* play.expect(Locator.attr("data-slot", "field"))
        .toHaveAttribute("data-disabled", "true")
      yield* play.expect(sendButton).toBeDisabled()
      yield* play.submit(Locator.tag("form"))
      yield* play.expectIgnored()
      yield* play.focus(infoButton)
      yield* play.expect(notesField).toHaveValue("Retry me")
      expect(play.root.emitted).toStrictEqual([changedComment("Retry me")])

      play.root.setProps(commentProps([]))
      yield* play.expect(notesField).toBeEnabled()
      yield* play.expect(Locator.attr("data-slot", "field"))
        .toHaveAttribute("data-disabled", false)
      yield* play.expect(sendButton).toBeEnabled()
      yield* play.expect(notesField).toBeFocused()
      yield* play.expect(notesField).toHaveValue("Retry me")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("re-renders the comment list when the comments prop changes", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        CommentHarness,
        commentProps([])
      )

      yield* play.expect(
        Locator.inside(commentsList, Locator.attr("data-slot", "item"))
      ).toHaveCount(0)

      play.root.setProps(commentProps([commentThird, commentFirst]))
      yield* play.expect(
        Locator.inside(commentsList, Locator.attr("data-slot", "item"))
      ).toHaveCount(2)
      const text = play.root.text()
      expect(text.indexOf(commentFirst.waiting)).toBeLessThan(
        text.indexOf(commentThird.waiting)
      )
      yield* play.expect(Locator.text(commentFirst.text)).toExist()
      yield* play.expect(Locator.text(commentThird.text)).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})

describe("ReviewRounds", () => {
  it.effect("renders the rounds newest first with agent rows and conditional decisions", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(RoundsHarness, {
        rounds: [roundFirst, roundSecond, roundOpen],
        labels: roundsLabels
      })

      yield* play.expect(roundsList).toExist()
      yield* play.expect(
        Locator.inside(roundsList, Locator.attr("data-slot", "item"))
      ).toHaveCount(3)
      yield* play.expect(
        Locator.and(
          Locator.inside(roundsList, Locator.attr("data-slot", "item")),
          Locator.and(
            Locator.attr("data-variant", "outline"),
            Locator.attr("data-size", "sm")
          )
        )
      ).toHaveCount(3)
      yield* play.expect(
        Locator.inside(roundsList, Locator.attr("data-slot", "item-title"))
      ).toHaveCount(3)

      const text = play.root.text()
      const thirdAt = text.indexOf(roundOpen.title)
      const secondAt = text.indexOf(roundSecond.title)
      const firstAt = text.indexOf(roundFirst.title)
      expect(thirdAt).toBeGreaterThanOrEqual(0)
      expect(secondAt).toBeGreaterThan(thirdAt)
      expect(firstAt).toBeGreaterThan(secondAt)
      expect(text.indexOf(roundOpen.summary)).toBeLessThan(
        text.indexOf(roundSecond.summary)
      )
      expect(text.indexOf(roundSecond.summary)).toBeLessThan(
        text.indexOf(roundFirst.summary)
      )

      yield* play.expect(Locator.text("First summary\nsecond line")).toExist()
      yield* play.expect(
        Locator.and(
          Locator.inside(roundsList, Locator.tag("p")),
          Locator.text(roundOpen.sent)
        )
      ).toHaveAttribute("class", /review-desk-review-details-muted-text/u)
      yield* play.expect(
        Locator.and(
          Locator.inside(roundsList, Locator.tag("p")),
          Locator.text(roundFirst.sent)
        )
      ).toExist()
      yield* play.expect(
        Locator.and(
          Locator.inside(roundsList, Locator.attr("data-slot", "avatar-fallback")),
          Locator.attr("class", /review-desk-review-details-agent-avatar/u)
        )
      ).toHaveCount(3)
      yield* play.expect(
        Locator.and(
          Locator.inside(roundsList, Locator.attr("data-slot", "avatar-fallback")),
          Locator.text(authorLabels.initials)
        )
      ).toHaveCount(2)
      const srOnly = Locator.inside(
        roundsList,
        Locator.className("review-desk-review-details-sr-only")
      )
      yield* play.expect(
        Locator.and(srOnly, Locator.text(authorLabels.agent))
      ).toHaveCount(3)
      yield* play.expect(
        Locator.and(srOnly, Locator.text(authorLabels.user))
      ).toHaveCount(2)

      const badges = Locator.inside(
        roundsList,
        Locator.attr("data-slot", "badge")
      )
      yield* play.expect(badges).toHaveCount(2)
      yield* play.expect(
        Locator.and(badges, Locator.attr("data-variant", "secondary"))
      ).toHaveCount(2)
      yield* play.expect(
        Locator.and(badges, Locator.text("Changes requested"))
      ).toExist()
      yield* play.expect(
        Locator.and(badges, Locator.text("Accepted"))
      ).toExist()
      yield* play.expect(
        Locator.and(
          Locator.inside(roundsList, Locator.tag("p")),
          Locator.text(roundsLabels.decided)
        )
      ).toHaveCount(2)
      yield* play.expect(Locator.text("Tighten spacing")).toExist()
      yield* play.expect(Locator.text("Fix copy")).toExist()

      const items = play.root.all(
        Locator.inside(roundsList, Locator.attr("data-slot", "item"))
      )
      expect(items).toHaveLength(3)
      const [openItem, secondItem, firstItem] = items
      if (
        openItem === undefined || openItem._tag !== "Element" ||
        secondItem === undefined || secondItem._tag !== "Element" ||
        firstItem === undefined || firstItem._tag !== "Element"
      ) {
        return yield* Effect.die(
          new Error("ReviewRounds: expected three round items")
        )
      }
      const textParagraphs = (item: typeof openItem) =>
        Locator.all(
          item,
          Locator.attr("class", /review-desk-review-details-text/u)
        )
      expect(textParagraphs(openItem)).toHaveLength(1)
      expect(Locator.textOf(openItem)).toContain(roundOpen.title)
      expect(Locator.textOf(openItem)).toContain(roundOpen.summary)
      expect(Locator.textOf(openItem)).not.toContain(roundsLabels.decided)
      expect(
        Locator.all(openItem, Locator.attr("data-slot", "badge"))
      ).toHaveLength(0)
      expect(textParagraphs(secondItem)).toHaveLength(1)
      expect(Locator.textOf(secondItem)).toContain(roundSecond.title)
      expect(Locator.textOf(secondItem)).toContain("Accepted")
      expect(Locator.textOf(secondItem)).toContain(roundsLabels.decided)
      expect(
        Locator.all(secondItem, Locator.attr("data-slot", "badge"))
      ).toHaveLength(1)
      expect(textParagraphs(firstItem)).toHaveLength(1)
      const notes = Locator.all(firstItem, Locator.className("review-desk-decision-note"))
      expect(notes.map((note) => Locator.textOf(note))).toStrictEqual([
        "Tighten spacing",
        "Fix copy"
      ])
      expect(Locator.textOf(firstItem)).toContain(roundFirst.title)
      expect(Locator.textOf(firstItem)).toContain("Tighten spacing")
      expect(Locator.textOf(firstItem)).toContain("Fix copy")
      expect(
        Locator.all(firstItem, Locator.attr("data-slot", "badge"))
      ).toHaveLength(1)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders no round items for an empty history", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(RoundsHarness, {
        rounds: [],
        labels: roundsLabels
      })

      yield* play.expect(roundsList).toExist()
      yield* play.expect(
        Locator.inside(roundsList, Locator.attr("data-slot", "item"))
      ).toHaveCount(0)
      expect(play.root.text()).toBe("")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})

describe("ReviewFacts", () => {
  it.effect("renders the fact rows and tag badges and omits the empty tag row and title", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(FactsHarness, factsProps(fullFacts))

      yield* play.expect(factsList).toExist()
      const rows = Locator.inside(
        factsList,
        Locator.className("review-desk-review-details-fact")
      )
      yield* play.expect(rows).toHaveCount(5)
      yield* play.expect(Locator.inside(factsList, Locator.tag("dt")))
        .toHaveCount(5)
      yield* play.expect(Locator.inside(factsList, Locator.tag("dd")))
        .toHaveCount(5)
      for (const label of [
        factsLabels.issue,
        factsLabels.session,
        factsLabels.page,
        factsLabels.tags,
        factsLabels.received
      ]) {
        yield* play.expect(Locator.and(Locator.tag("dt"), Locator.text(label)))
          .toExist()
      }
      const text = play.root.text()
      expect(text.indexOf(factsLabels.issue)).toBeLessThan(
        text.indexOf(factsLabels.session)
      )
      expect(text.indexOf(factsLabels.session)).toBeLessThan(
        text.indexOf(factsLabels.page)
      )
      expect(text.indexOf(factsLabels.page)).toBeLessThan(
        text.indexOf(factsLabels.tags)
      )
      expect(text.indexOf(factsLabels.tags)).toBeLessThan(
        text.indexOf(factsLabels.received)
      )
      yield* play.expect(
        Locator.and(
          Locator.tag("dd"),
          Locator.text("SHOP-101 \u00b7 Card layout")
        )
      ).toExist()
      yield* play.expect(
        Locator.and(Locator.tag("dd"), Locator.text("session-134"))
      ).toExist()
      yield* play.expect(
        Locator.and(Locator.tag("dd"), Locator.text("Checkout"))
      ).toExist()
      yield* play.expect(
        Locator.and(Locator.tag("dd"), Locator.text("25 minutes ago"))
      ).toExist()
      const tags = Locator.inside(
        factsList,
        Locator.className("review-desk-review-details-tags")
      )
      yield* play.expect(tags).toExist()
      yield* play.expect(Locator.inside(tags, Locator.attr("data-slot", "badge")))
        .toHaveCount(2)
      yield* play.expect(
        Locator.and(
          Locator.inside(tags, Locator.attr("data-slot", "badge")),
          Locator.attr("data-variant", "outline")
        )
      ).toHaveCount(2)
      yield* play.expect(Locator.and(Locator.inside(tags, Locator.tag("span")), Locator.text("mobile")))
        .toExist()
      yield* play.expect(Locator.and(Locator.inside(tags, Locator.tag("span")), Locator.text("cart")))
        .toExist()
      yield* play.expect(
        Locator.and(
          Locator.tag("dd"),
          Locator.text("Checkout")
        )
      ).toExist()

      play.root.setProps(
        factsProps({
          ...fullFacts,
          issueTitle: "",
          tags: []
        })
      )
      yield* play.expect(rows).toHaveCount(4)
      yield* play.expect(Locator.inside(factsList, Locator.tag("dt")))
        .toHaveCount(4)
      yield* play.expect(
        Locator.and(Locator.tag("dt"), Locator.text(factsLabels.tags))
      ).toHaveCount(0)
      yield* play.expect(Locator.className("review-desk-review-details-tags"))
        .toHaveCount(0)
      yield* play.expect(
        Locator.and(Locator.tag("dd"), Locator.text("SHOP-101"))
      ).toExist()
      expect(play.root.text()).not.toContain("\u00b7")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("renders the issue without a title and with a single tag", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        FactsHarness,
        factsProps({
          issueKey: "SHOP-101",
          sessionId: "session-134",
          page: "Checkout",
          tags: ["design"],
          received: "just now"
        })
      )

      yield* play.expect(
        Locator.inside(
          factsList,
          Locator.className("review-desk-review-details-fact")
        )
      ).toHaveCount(5)
      const issueValue = play.root.get(
        Locator.and(Locator.tag("dd"), Locator.text("SHOP-101"))
      )
      expect(issueValue._tag).toBe("Element")
      if (issueValue._tag === "Element") {
        expect(issueValue.children).toHaveLength(1)
      }
      yield* play.expect(
        Locator.inside(factsList, Locator.attr("data-slot", "badge"))
      ).toHaveCount(1)
      yield* play.expect(Locator.and(Locator.attr("data-slot", "badge"), Locator.text("design")))
        .toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})

describe("review history order", () => {
  it("orders comments oldest first with a stable order for equal timestamps", () => {
    const sameFirst: ReviewCommentEntry = {
      ...commentFirst,
      id: "same-1",
      at: "2026-01-02T08:00:00.000Z"
    }
    const sameSecond: ReviewCommentEntry = {
      ...commentThird,
      id: "same-2",
      at: "2026-01-02T08:00:00.000Z"
    }
    const input = [commentThird, sameSecond, commentFirst, sameFirst]
    const ordered = commentEntriesInOrder(input)

    expect(ordered.map((entry) => entry.id)).toStrictEqual([
      commentFirst.id,
      sameSecond.id,
      sameFirst.id,
      commentThird.id
    ])
    expect(input.map((entry) => entry.id)).toStrictEqual([
      commentThird.id,
      sameSecond.id,
      commentFirst.id,
      sameFirst.id
    ])
    expect(commentEntriesInOrder([])).toStrictEqual([])
    expect(ordered).not.toBe(input)
  })

  it("orders rounds newest first without changing the input", () => {
    const input = [roundFirst, roundSecond, roundOpen]
    const ordered = roundEntriesInOrder(input)

    expect(ordered.map((entry) => entry.n)).toStrictEqual([3, 2, 1])
    expect(input.map((entry) => entry.n)).toStrictEqual([1, 2, 3])
    expect(roundEntriesInOrder([])).toStrictEqual([])
    expect(ordered).not.toBe(input)
  })
})

describe("ReviewCommentsEvents", () => {
  it("constructs the typed events with their fields", () => {
    expect(ReviewCommentsEvents.ChangedComment({ text: "Draft" }))
      .toStrictEqual({ _tag: "ChangedComment", text: "Draft" })
    expect(ReviewCommentsEvents.RequestedComment({ text: "Trimmed" }))
      .toStrictEqual({ _tag: "RequestedComment", text: "Trimmed" })
  })
})
