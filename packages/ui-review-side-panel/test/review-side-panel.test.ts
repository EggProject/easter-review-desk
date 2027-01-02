import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Outcome, Review } from "@easter-review-desk/domain-schemas/review"
import { ReviewDraftProvider } from "@easter-review-desk/ui-review-draft/review-draft"
import {
  ReviewDecisionLabels,
  ReviewDecisionSummary
} from "@easter-review-desk/ui-review-decision/review-decision"
import {
  ReviewCommentEntry,
  ReviewDetailsPopup,
  ReviewFactsFields,
  ReviewRoundEntry
} from "@easter-review-desk/ui-review-details/review-details"
import type {
  ReviewAuthorLabels,
  ReviewCommentsLabels,
  ReviewFactsLabels,
  ReviewRoundsLabels
} from "@easter-review-desk/ui-review-details/review-details"
import {
  ReviewSidePanel,
  ReviewSidePanelEvents,
  ReviewSidePanelTab
} from "../src/review-side-panel.ts"
import type { ReviewSidePanelLabels } from "../src/review-side-panel.ts"

const authorLabels: ReviewAuthorLabels = {
  agent: "Agent",
  user: "You",
  initials: "YOU"
}

const decisionLabels: ReviewDecisionLabels = {
  options: "Options",
  recommended: "Recommended",
  comment: "Comment or requested change",
  accept: "Accept",
  change: "Accept with changes",
  reject: "Reject all",
  optionHint: "Choose an option to accept.",
  noteHint: "Add a comment to request changes or reject.",
  outcomes: {
    accepted: "Accepted",
    "accepted-with-changes": "Accepted with changes",
    rejected: "Rejected"
  }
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

const sideLabels: ReviewSidePanelLabels = {
  tabs: {
    decision: "Decision",
    facts: "Facts"
  },
  decision: decisionLabels,
  statusLabel: "Waiting for an agent",
  comments: commentLabels,
  rounds: roundsLabels,
  facts: factsLabels
}

const optionFixtures = [
  {
    id: "compact",
    label: "Compact layout",
    description: "Shows the short card",
    recommended: true
  },
  {
    id: "full",
    label: "Full layout",
    description: "Shows every field",
    recommended: false
  }
]

const shot = {
  id: "shot-1",
  src: "/media/shot-1.png",
  width: 800,
  measuredWidth: 800,
  height: 600,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
}

interface ReviewOverrides {
  readonly id?: string
  readonly question?: string
  readonly status?: Review["status"]
  readonly decisionId?: string
  readonly options?: ReadonlyArray<{
    readonly id: string
    readonly label: string
    readonly description: string
    readonly recommended: boolean
  }>
}

const makeReview = (overrides: ReviewOverrides = {}): Review => {
  const options = (overrides.options ?? []).map((option) => ({
    id: option.id,
    label: option.label,
    description: option.description,
    recommended: option.recommended
  }))
  const base = {
    id: overrides.id ?? "review-1",
    title: "Check the picture",
    question: overrides.question ?? "Is the layout right?",
    issueKey: "#134",
    sessionId: "session-134",
    page: "review",
    tags: [],
    status: overrides.status ?? "waiting-user",
    createdAt: "2026-01-01T00:00:00.000Z",
    rounds: [],
    options,
    markers: [],
    comments: [],
    ...(overrides.decisionId === undefined
      ? {}
      : { decisionId: overrides.decisionId })
  }
  return {
    ...base,
    kind: "single",
    sides: [{ id: "a", label: "Result", shots: [shot] }]
  }
}

const acceptedDecision: Decision = {
  id: "decision-1",
  reviewId: "review-1",
  reviewTitle: "Check the picture",
  issueKey: "#134",
  sessionId: "session-134",
  outcome: "accepted",
  optionId: "compact",
  optionLabel: "Compact layout",
  note: "",
  at: "2026-01-01T00:10:00.000Z"
}

const decisionSummary: ReviewDecisionSummary = {
  choice: "Compact layout",
  notes: ["Line one", "Line two"],
  waiting: "2 minutes ago"
}

const commentOne: ReviewCommentEntry = {
  id: "comment-1",
  author: "agent",
  text: "Check the heading",
  at: "2026-01-01T08:00:00.000Z",
  waiting: "Two days ago"
}

const commentTwo: ReviewCommentEntry = {
  id: "comment-2",
  author: "user",
  text: "Updated copy",
  at: "2026-01-02T08:00:00.000Z",
  waiting: "One day ago"
}

const roundOne: ReviewRoundEntry = {
  n: 1,
  title: "Round 1",
  sent: "Agent sent 2 days ago",
  summary: "First pass",
  decision: {
    label: "Changes requested",
    notes: ["Tighten spacing"]
  }
}

const roundTwo: ReviewRoundEntry = {
  n: 2,
  title: "Round 2",
  sent: "Agent sent just now",
  summary: "Second pass",
  decision: {
    label: "Accepted",
    notes: []
  }
}

const fullFacts: ReviewFactsFields = {
  issueKey: "SHOP-101",
  issueTitle: "Card layout",
  sessionId: "session-134",
  page: "Checkout",
  tags: ["mobile", "cart"],
  received: "25 minutes ago"
}

const bareFacts: ReviewFactsFields = {
  issueKey: "SHOP-102",
  sessionId: "session-135",
  page: "Cart",
  tags: [],
  received: "just now"
}

const SideHarnessMessage = UiSchema.TaggedEnum({
  TabSelected: { tab: ReviewSidePanelTab },
  DecisionRequested: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  },
  DecisionNoteEdited: { note: Schema.String },
  CommentEdited: { text: Schema.String },
  CommentRequested: { text: Schema.String },
  SlotPressed: {}
})

const SideHarnessEvents = UiSchema.TaggedEnum({
  SelectedTab: { tab: ReviewSidePanelTab },
  RequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  },
  ChangedNote: { note: Schema.String },
  ChangedComment: { text: Schema.String },
  RequestedComment: { text: Schema.String },
  SlotPressed: {}
})

const SideHarnessProps = Schema.Struct({
  review: Review,
  initialTab: ReviewSidePanelTab,
  comments: Schema.Array(ReviewCommentEntry),
  rounds: Schema.Array(ReviewRoundEntry),
  facts: ReviewFactsFields,
  decision: Schema.optional(Decision),
  decisionSummary: Schema.optional(ReviewDecisionSummary),
  decisionSending: Schema.optional(Schema.Boolean),
  decisionBlocked: Schema.optional(Schema.Boolean),
  commentSending: Schema.optional(Schema.Boolean),
  popup: Schema.optional(ReviewDetailsPopup),
  decisionSlot: Schema.optional(Schema.Boolean),
  clearCommentOnRequest: Schema.optional(Schema.Boolean)
})
type SideHarnessProps = typeof SideHarnessProps.Type

const SideHarness = Html.component({
  name: "ReviewSidePanelHarness",
  props: SideHarnessProps,
  model: Schema.Struct({ commentText: Schema.String }),
  message: SideHarnessMessage,
  events: SideHarnessEvents
}).make({
  init: () => ({ commentText: "" }),
  update: {
    TabSelected: ($, { tab }) =>
      $.emit(SideHarnessEvents.SelectedTab({ tab })),
    DecisionNoteEdited: ($, { note }) => $.emit(SideHarnessEvents.ChangedNote({ note })),
    DecisionRequested: ($, { outcome, note, optionId }) =>
      $.emit(
        SideHarnessEvents.RequestedDecision({
          outcome,
          note,
          ...(optionId === undefined ? {} : { optionId })
        })
      ),
    CommentEdited: ($, { text }) =>
      $.evolve({ commentText: text }).emit(
        SideHarnessEvents.ChangedComment({ text })
      ),
    CommentRequested: ($, { text }) => {
      const event = SideHarnessEvents.RequestedComment({ text })
      return $.props.clearCommentOnRequest === true
        ? $.evolve({ commentText: "" }).emit(event)
        : $.emit(event)
    },
    SlotPressed: ($) => $.emit(SideHarnessEvents.SlotPressed())
  },
  view: (h, model) =>
    ReviewDraftProvider(h, {
      props: {},
      view: () =>
        ReviewSidePanel(h, {
          review: h.props.review,
          labels: sideLabels,
          initialTab: h.props.initialTab,
          ...(h.props.decision === undefined
            ? {}
            : { decision: h.props.decision }),
          ...(h.props.decisionSummary === undefined
            ? {}
            : { decisionSummary: h.props.decisionSummary }),
          ...(h.props.decisionSending === undefined
            ? {}
            : { decisionSending: h.props.decisionSending }),
          ...(h.props.decisionBlocked === undefined
            ? {}
            : { decisionBlocked: h.props.decisionBlocked }),
          comments: h.props.comments,
          commentText: model.commentText,
          ...(h.props.commentSending === undefined
            ? {}
            : { commentSending: h.props.commentSending }),
          rounds: h.props.rounds,
          facts: h.props.facts,
          ...(h.props.popup === undefined ? {} : { popup: h.props.popup }),
          formatComments: (total) => ["Comments (", String(total), ")"],
          formatRounds: (total) => ["Rounds (", String(total), ")"],
          ...(h.props.decisionSlot === true
            ? {
                decisionSlot: h.div
                  .class("batch-decision-slot")
                  .children(
                    h.p.children("Batch decision"),
                    h.button
                      .attr("type", "button")
                      .on("click", SideHarnessMessage.SlotPressed())
                      .children("Batch decision action")
                  )
              }
            : {}),
          onEmit: {
            SelectedTab: ({ tab }) =>
              SideHarnessMessage.TabSelected({ tab }),
            ChangedNote: ({ note }) => SideHarnessMessage.DecisionNoteEdited({ note }),
            RequestedDecision: ({ outcome, note, optionId }) =>
              SideHarnessMessage.DecisionRequested({
                outcome,
                note,
                ...(optionId === undefined ? {} : { optionId })
              }),
            ChangedComment: ({ text }) =>
              SideHarnessMessage.CommentEdited({ text }),
            RequestedComment: ({ text }) =>
              SideHarnessMessage.CommentRequested({ text })
          }
        })
    })
})

interface SidePropsInput {
  readonly review: Review
  readonly initialTab?: ReviewSidePanelTab
  readonly comments?: ReadonlyArray<ReviewCommentEntry>
  readonly rounds?: ReadonlyArray<ReviewRoundEntry>
  readonly facts?: ReviewFactsFields
  readonly decision?: Decision
  readonly decisionSummary?: ReviewDecisionSummary
  readonly decisionSending?: boolean
  readonly decisionBlocked?: boolean
  readonly commentSending?: boolean
  readonly popup?: ReviewDetailsPopup
  readonly decisionSlot?: boolean
  readonly clearCommentOnRequest?: boolean
}

const sideProps = (input: SidePropsInput): SideHarnessProps => ({
  review: input.review,
  initialTab: input.initialTab ?? "decision",
  comments: input.comments ?? [],
  rounds: input.rounds ?? [],
  facts: input.facts ?? fullFacts,
  ...(input.decision === undefined ? {} : { decision: input.decision }),
  ...(input.decisionSummary === undefined
    ? {}
    : { decisionSummary: input.decisionSummary }),
  ...(input.decisionSending === undefined
    ? {}
    : { decisionSending: input.decisionSending }),
  ...(input.decisionBlocked === undefined
    ? {}
    : { decisionBlocked: input.decisionBlocked }),
  ...(input.commentSending === undefined
    ? {}
    : { commentSending: input.commentSending }),
  ...(input.popup === undefined ? {} : { popup: input.popup }),
  ...(input.decisionSlot === undefined
    ? {}
    : { decisionSlot: input.decisionSlot }),
  ...(input.clearCommentOnRequest === undefined
    ? {}
    : { clearCommentOnRequest: input.clearCommentOnRequest })
})

const decisionTab = HtmlLocator.role("tab", { name: "Decision" })
const factsTab = HtmlLocator.role("tab", { name: "Facts" })
const commentsTab = (total: number) =>
  HtmlLocator.role("tab", { name: `Comments (${String(total)})` })
const roundsTab = (total: number) =>
  HtmlLocator.role("tab", { name: `Rounds (${String(total)})` })
const decisionPanel = HtmlLocator.role("tabpanel", { name: "Decision" })
const commentsPanel = (total: number) =>
  HtmlLocator.role("tabpanel", { name: `Comments (${String(total)})` })
const roundsPanel = (total: number) =>
  HtmlLocator.role("tabpanel", { name: `Rounds (${String(total)})` })
const factsPanel = HtmlLocator.role("tabpanel", { name: "Facts" })
const decisionNote = HtmlLocator.role("textbox", {
  name: decisionLabels.comment
})
const commentNote = HtmlLocator.role("textbox", {
  name: commentLabels.addComment
})
const commentInfo = HtmlLocator.role("button", {
  name: commentLabels.commentScope
})
const sendButton = HtmlLocator.role("button", { name: commentLabels.send })
const acceptButton = HtmlLocator.role("button", { name: decisionLabels.accept })
const changeButton = HtmlLocator.role("button", {
  name: decisionLabels.change
})
const rejectButton = HtmlLocator.role("button", { name: decisionLabels.reject })
const optionsGroup = HtmlLocator.role("radiogroup", {
  name: decisionLabels.options
})
const compactOption = HtmlLocator.role("radio", { name: /Compact layout/u })
const fullOption = HtmlLocator.role("radio", { name: "Full layout" })
const slotButton = HtmlLocator.role("button", {
  name: "Batch decision action"
})

const sidePanelRole = Locator.and(
  Locator.className("review-desk-review-side-panel"),
  Locator.attr("data-slot", "tabs")
)
const sidePanelList = Locator.and(
  Locator.className("review-desk-review-side-panel-tabs"),
  Locator.attr("role", "tablist")
)
const commentsList = Locator.className(
  "review-desk-review-details-comments-list"
)
const roundsList = Locator.className("review-desk-review-details-rounds")
const factsList = Locator.className("review-desk-review-details-facts")

const selectedTab = (tab: ReviewSidePanelTab) =>
  SideHarnessEvents.SelectedTab({ tab })
const changedComment = (text: string) =>
  SideHarnessEvents.ChangedComment({ text })
const requestedComment = (text: string) =>
  SideHarnessEvents.RequestedComment({ text })
const requestedDecision = (input: {
  readonly outcome: Outcome
  readonly note: string
  readonly optionId?: string
}) =>
  SideHarnessEvents.RequestedDecision({
    outcome: input.outcome,
    note: input.note,
    ...(input.optionId === undefined ? {} : { optionId: input.optionId })
  })

describe("ReviewSidePanel", () => {
  it.effect("renders the four tabs, the counts, the decision panel and the mounted hidden panels", () =>
    Effect.gen(function*() {
      const review = makeReview({ options: optionFixtures })
      const play = yield* HtmlPlay.make(
        SideHarness,
        sideProps({
          review,
          comments: [commentTwo, commentOne],
          rounds: [roundOne],
          facts: fullFacts
        })
      )

      yield* play.expect(sidePanelRole).toExist()
      const root = play.root.get(sidePanelRole)
      expect(root._tag).toBe("Element")
      if (root._tag === "Element") {
        expect(root.attrs["class"]).toContain("review-desk-tabs")
        expect(root.attrs["class"]).toContain("review-desk-review-side-panel")
      }
      yield* play.expect(sidePanelList).toExist()
      yield* play.expect(sidePanelList).toHaveAttribute("data-slot", "tabs-list")

      yield* play.expect(decisionTab).toExist()
      yield* play.expect(commentsTab(2)).toExist()
      yield* play.expect(roundsTab(1)).toExist()
      yield* play.expect(factsTab).toExist()
      yield* play.expect(decisionTab).toHaveAttribute("aria-selected", "true")
      yield* play.expect(commentsTab(2)).toHaveAttribute(
        "aria-selected",
        "false"
      )
      yield* play.expect(roundsTab(1)).toHaveAttribute(
        "aria-selected",
        "false"
      )
      yield* play.expect(factsTab).toHaveAttribute("aria-selected", "false")

      yield* play.expect(decisionPanel).toExist()
      yield* play.expect(
        Locator.inside(decisionPanel, Locator.text(review.question))
      ).toExist()
      yield* play.expect(optionsGroup).toExist()
      yield* play.expect(compactOption).toExist()
      yield* play.expect(fullOption).toExist()
      yield* play.expect(Locator.text("Recommended")).toExist()
      yield* play.expect(decisionNote).toBeEnabled()
      yield* play.expect(decisionNote).toHaveValue("")
      yield* play.expect(acceptButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()

      yield* play.expect(Locator.attr("role", "tabpanel")).toHaveCount(2)
      const decisionTabNode = play.root.get(decisionTab)
      const commentsTabNode = play.root.get(commentsTab(2))
      if (
        decisionTabNode._tag !== "Element" ||
        commentsTabNode._tag !== "Element"
      ) {
        return yield* Effect.die(
          new Error("ReviewSidePanel: expected the tab elements")
        )
      }
      const decisionTabId = decisionTabNode.attrs["id"]
      const commentsTabId = commentsTabNode.attrs["id"]
      if (decisionTabId === undefined || commentsTabId === undefined) {
        return yield* Effect.die(
          new Error("ReviewSidePanel: expected the tab ids")
        )
      }
      const decisionPanelByTab = Locator.and(
        Locator.attr("role", "tabpanel"),
        Locator.attr("aria-labelledby", decisionTabId)
      )
      const commentsPanelByTab = Locator.and(
        Locator.attr("role", "tabpanel"),
        Locator.attr("aria-labelledby", commentsTabId)
      )
      yield* play.expect(decisionPanelByTab).toHaveAttribute("hidden", false)
      yield* play.expect(decisionPanelByTab).toHaveAttribute("inert", false)
      yield* play.expect(commentsPanelByTab).toHaveAttribute("hidden")
      yield* play.expect(commentsPanelByTab).toHaveAttribute("inert")
      yield* play.expect(
        Locator.inside(commentsPanelByTab, Locator.attr("data-slot", "textarea"))
      ).toHaveCount(1)
      yield* play.expect(
        Locator.inside(commentsPanelByTab, Locator.text(commentLabels.addComment))
      ).toExist()
      yield* play.expect(
        Locator.inside(commentsPanelByTab, commentsList)
      ).toExist()
      yield* play.expect(
        Locator.inside(commentsPanelByTab, Locator.attr("data-slot", "item"))
      ).toHaveCount(2)
      yield* play.expect(roundsList).toHaveCount(0)
      yield* play.expect(factsList).toHaveCount(0)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("switches tabs by click, reports each selection and shows its content", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        SideHarness,
        sideProps({
          review: makeReview({ options: optionFixtures }),
          comments: [commentOne, commentTwo],
          rounds: [roundOne],
          facts: fullFacts
        })
      )

      yield* play.click(commentsTab(2))
      yield* play.expect(commentsTab(2)).toHaveAttribute("aria-selected", "true")
      yield* play.expect(decisionTab).toHaveAttribute("aria-selected", "false")
      yield* play.expect(commentsPanel(2)).toExist()
      yield* play.expect(commentNote).toBeEnabled()
      yield* play.expect(commentNote).toHaveValue("")
      yield* play.expect(
        Locator.inside(commentsList, Locator.attr("data-slot", "item"))
      ).toHaveCount(2)
      yield* play.expect(Locator.text("Updated copy")).toExist()

      yield* play.click(roundsTab(1))
      yield* play.expect(roundsTab(1)).toHaveAttribute("aria-selected", "true")
      yield* play.expect(roundsPanel(1)).toExist()
      yield* play.expect(
        Locator.inside(roundsList, Locator.attr("data-slot", "item"))
      ).toHaveCount(1)
      yield* play.expect(Locator.text("First pass")).toExist()

      yield* play.click(factsTab)
      yield* play.expect(factsTab).toHaveAttribute("aria-selected", "true")
      yield* play.expect(factsPanel).toExist()
      yield* play.expect(
        Locator.inside(factsList, Locator.tag("dt"))
      ).toHaveCount(5)
      yield* play.expect(Locator.text("SHOP-101 \u00b7 Card layout")).toExist()

      yield* play.click(decisionTab)
      yield* play.expect(decisionTab).toHaveAttribute("aria-selected", "true")
      yield* play.expect(decisionPanel).toExist()
      yield* play.expect(optionsGroup).toExist()
      yield* play.expect(
        Locator.inside(decisionPanel, Locator.text("Is the layout right?"))
      ).toExist()

      expect(play.root.emitted).toStrictEqual([
        selectedTab("comments"),
        selectedTab("rounds"),
        selectedTab("facts"),
        selectedTab("decision")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the decision note, draft option and comment by keeping the panels mounted", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        SideHarness,
        sideProps({
          review: makeReview({ options: optionFixtures })
        })
      )

      yield* play.click(compactOption)
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "true")
      yield* play.type(decisionNote, "Keep decision note")
      yield* play.expect(decisionNote).toHaveValue("Keep decision note")

      yield* play.click(commentsTab(0))
      yield* play.type(commentNote, "Keep comment note")
      yield* play.expect(commentNote).toHaveValue("Keep comment note")

      yield* play.click(roundsTab(0))
      yield* play.click(decisionTab)
      yield* play.expect(decisionNote).toHaveValue("Keep decision note")
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "true")

      yield* play.click(commentsTab(0))
      yield* play.expect(commentNote).toHaveValue("Keep comment note")

      expect(play.root.emitted).toStrictEqual([
        SideHarnessEvents.ChangedNote({ note: "Keep decision note" }),
        selectedTab("comments"),
        changedComment("Keep comment note"),
        selectedTab("rounds"),
        selectedTab("decision"),
        selectedTab("comments")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("forwards the decision request and the trimmed comment and clears the comment on request", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        SideHarness,
        sideProps({
          review: makeReview({ options: optionFixtures }),
          clearCommentOnRequest: true
        })
      )

      yield* play.click(compactOption)
      yield* play.type(decisionNote, "  Ship compact  ")
      yield* play.expect(acceptButton).toBeEnabled()
      yield* play.click(acceptButton)

      yield* play.click(commentsTab(0))
      yield* play.type(commentNote, "  Nice work  ")
      yield* play.expect(sendButton).toBeEnabled()
      yield* play.click(sendButton)
      yield* play.expect(commentNote).toHaveValue("")
      yield* play.expect(sendButton).toBeDisabled()

      expect(play.root.emitted).toStrictEqual([
        SideHarnessEvents.ChangedNote({ note: "  Ship compact  " }),
        requestedDecision({
          outcome: "accepted",
          note: "Ship compact",
          optionId: "compact"
        }),
        selectedTab("comments"),
        changedComment("  Nice work  "),
        requestedComment("Nice work")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("updates the labels and content on a review change while keeping the selected tab", () =>
    Effect.gen(function*() {
      const firstReview = makeReview({
        id: "review-1",
        question: "First question?",
        options: optionFixtures
      })
      const secondReview = makeReview({
        id: "review-2",
        question: "Second question?",
        options: optionFixtures
      })
      const play = yield* HtmlPlay.make(
        SideHarness,
        sideProps({
          review: firstReview,
          comments: [commentOne],
          rounds: [roundOne],
          facts: fullFacts
        })
      )

      yield* play.type(decisionNote, "Old note")
      yield* play.expect(decisionNote).toHaveValue("Old note")
      yield* play.click(roundsTab(1))
      yield* play.expect(Locator.text("First pass")).toExist()

      play.root.setProps(
        sideProps({
          review: secondReview,
          initialTab: "decision",
          comments: [commentOne, commentTwo],
          rounds: [roundOne, roundTwo],
          facts: bareFacts
        })
      )

      yield* play.expect(roundsTab(2)).toExist()
      yield* play.expect(roundsTab(2)).toHaveAttribute("aria-selected", "true")
      yield* play.expect(commentsTab(2)).toExist()
      yield* play.expect(roundsPanel(2)).toExist()
      yield* play.expect(
        Locator.inside(roundsList, Locator.attr("data-slot", "item"))
      ).toHaveCount(2)
      const roundsText = play.root.text()
      expect(roundsText.indexOf("Round 2")).toBeLessThan(
        roundsText.indexOf("Round 1")
      )
      yield* play.expect(Locator.text("First question?")).toHaveCount(0)

      yield* play.click(decisionTab)
      yield* play.expect(
        Locator.inside(decisionPanel, Locator.text("Second question?"))
      ).toExist()
      yield* play.expect(decisionNote).toHaveValue("")
      yield* play.expect(Locator.text("First question?")).toHaveCount(0)

      yield* play.click(factsTab)
      yield* play.expect(
        Locator.inside(factsList, Locator.className("review-desk-review-details-fact"))
      ).toHaveCount(4)
      yield* play.expect(Locator.text("SHOP-102")).toExist()
      yield* play.expect(
        Locator.and(Locator.tag("dt"), Locator.text(factsLabels.tags))
      ).toHaveCount(0)

      expect(play.root.emitted).toStrictEqual([
        SideHarnessEvents.ChangedNote({ note: "Old note" }),
        selectedTab("rounds"),
        SideHarnessEvents.ChangedNote({ note: "" }),
        selectedTab("decision"),
        selectedTab("facts")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the decision summary for a decided review and the status fallback", () =>
    Effect.gen(function*() {
      const decidedReview = makeReview({
        status: "decided",
        decisionId: "decision-1"
      })
      const play = yield* HtmlPlay.make(
        SideHarness,
        sideProps({
          review: decidedReview,
          decision: acceptedDecision,
          decisionSummary
        })
      )

      yield* play.expect(Locator.inside(decisionPanel, Locator.text(decidedReview.question)))
        .toExist()
      yield* play.expect(HtmlLocator.role("alert")).toExist()
      yield* play.expect(Locator.attr("data-slot", "alert-title"))
        .toHaveText("Accepted")
      const description = Locator.inside(
        Locator.attr("data-slot", "alert-description"),
        Locator.text("Compact layout")
      )
      yield* play.expect(description).toExist()
      yield* play.expect(Locator.text("Line one")).toExist()
      yield* play.expect(Locator.text("Line two")).toExist()
      yield* play.expect(Locator.text("2 minutes ago")).toExist()
      yield* play.expect(optionsGroup).toHaveCount(0)
      yield* play.expect(decisionNote).toHaveCount(0)
      yield* play.expect(acceptButton).toHaveCount(0)

      const fallbackReview = makeReview({
        status: "decided"
      })
      const fallback = yield* HtmlPlay.make(
        SideHarness,
        sideProps({ review: fallbackReview })
      )
      yield* fallback.expect(Locator.attr("data-slot", "alert-title"))
        .toHaveText(sideLabels.statusLabel)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("applies the decision sending and blocked flags and the comment sending flag", () =>
    Effect.gen(function*() {
      const review = makeReview({ options: optionFixtures })
      const play = yield* HtmlPlay.make(
        SideHarness,
        sideProps({ review, decisionSending: true })
      )

      yield* play.expect(decisionNote).toBeDisabled()
      yield* play.expect(acceptButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()

      play.root.setProps(
        sideProps({
          review,
          decisionSending: false,
          decisionBlocked: true
        })
      )
      yield* play.expect(decisionNote).toBeEnabled()
      yield* play.expect(acceptButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()
      yield* play.type(decisionNote, "Blocked note")
      yield* play.expect(decisionNote).toHaveValue("Blocked note")
      yield* play.expect(acceptButton).toBeDisabled()

      play.root.setProps(
        sideProps({
          review,
          decisionSending: false,
          decisionBlocked: false
        })
      )
      yield* play.click(compactOption)
      yield* play.expect(acceptButton).toBeEnabled()
      yield* play.expect(decisionNote).toHaveValue("Blocked note")

      yield* play.click(commentsTab(0))
      yield* play.type(commentNote, "Hold on")
      yield* play.expect(sendButton).toBeEnabled()
      play.root.setProps(
        sideProps({
          review,
          decisionSending: false,
          decisionBlocked: false,
          commentSending: true
        })
      )
      yield* play.expect(commentNote).toBeDisabled()
      yield* play.expect(sendButton).toBeDisabled()
      yield* play.expect(commentNote).toHaveValue("Hold on")
      yield* play.focus(commentInfo)
      play.root.setProps(
        sideProps({
          review,
          decisionSending: false,
          decisionBlocked: false
        })
      )
      yield* play.expect(commentNote).toBeEnabled()
      yield* play.expect(sendButton).toBeEnabled()
      yield* play.expect(commentNote).toHaveValue("Hold on")
      yield* play.expect(commentNote).toBeFocused()

      expect(play.root.emitted).toStrictEqual([
        SideHarnessEvents.ChangedNote({ note: "Blocked note" }),
        selectedTab("comments"),
        changedComment("Hold on")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("replaces the decision form with the decision slot and forwards its own events", () =>
    Effect.gen(function*() {
      const review = makeReview({ options: optionFixtures })
      const play = yield* HtmlPlay.make(
        SideHarness,
        sideProps({
          review,
          decisionSlot: true
        })
      )

      yield* play.expect(decisionPanel).toExist()
      yield* play.expect(
        Locator.inside(decisionPanel, Locator.text(review.question))
      ).toExist()
      yield* play.expect(Locator.text("Batch decision")).toExist()
      yield* play.expect(slotButton).toExist()
      yield* play.expect(optionsGroup).toHaveCount(0)
      yield* play.expect(acceptButton).toHaveCount(0)
      yield* play.expect(decisionNote).toHaveCount(0)

      yield* play.click(slotButton)
      yield* play.click(commentsTab(0))
      yield* play.expect(commentsPanel(0)).toExist()
      yield* play.expect(commentNote).toBeEnabled()

      expect(play.root.emitted).toStrictEqual([
        SideHarnessEvents.SlotPressed(),
        selectedTab("comments")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("starts on the configured tab and moves focus with the arrow, Home and End keys", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        SideHarness,
        sideProps({
          review: makeReview({ options: optionFixtures }),
          initialTab: "facts",
          comments: [commentOne],
          rounds: [roundOne],
          facts: fullFacts
        })
      )

      yield* play.expect(factsTab).toHaveAttribute("aria-selected", "true")
      yield* play.expect(decisionTab).toHaveAttribute("aria-selected", "false")
      yield* play.expect(factsPanel).toExist()
      yield* play.expect(commentsTab(1)).toExist()
      yield* play.expect(roundsTab(1)).toExist()

      yield* play.focus(decisionTab)
      yield* play.press("ArrowRight")
      yield* play.expect(commentsTab(1)).toBeFocused()
      yield* play.expect(decisionTab).toHaveAttribute("aria-selected", "false")
      yield* play.expect(factsTab).toHaveAttribute("aria-selected", "true")
      yield* play.press("ArrowRight")
      yield* play.expect(roundsTab(1)).toBeFocused()
      yield* play.press("End")
      yield* play.expect(factsTab).toBeFocused()
      yield* play.press("Home")
      yield* play.expect(decisionTab).toBeFocused()
      expect(play.root.emitted).toStrictEqual([])

      yield* play.click(commentsTab(1))
      yield* play.expect(commentsTab(1)).toHaveAttribute("aria-selected", "true")
      yield* play.expect(commentsPanel(1)).toExist()
      expect(play.root.emitted).toStrictEqual([selectedTab("comments")])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})

describe("ReviewSidePanelEvents", () => {
  it("constructs the typed events and lists the tabs", () => {
    expect(ReviewSidePanelTab.literals).toStrictEqual([
      "decision",
      "comments",
      "rounds",
      "facts"
    ])
    expect(ReviewSidePanelEvents.SelectedTab({ tab: "comments" }))
      .toStrictEqual({ _tag: "SelectedTab", tab: "comments" })
    expect(
      ReviewSidePanelEvents.RequestedDecision({
        outcome: "accepted",
        note: "ok",
        optionId: "compact"
      })
    ).toStrictEqual({
      _tag: "RequestedDecision",
      outcome: "accepted",
      note: "ok",
      optionId: "compact"
    })
    expect(
      ReviewSidePanelEvents.RequestedDecision({
        outcome: "rejected",
        note: "no"
      })
    ).toStrictEqual({
      _tag: "RequestedDecision",
      outcome: "rejected",
      note: "no"
    })
    expect(ReviewSidePanelEvents.ChangedComment({ text: "draft" }))
      .toStrictEqual({ _tag: "ChangedComment", text: "draft" })
    expect(ReviewSidePanelEvents.RequestedComment({ text: "sent" }))
      .toStrictEqual({ _tag: "RequestedComment", text: "sent" })
  })
})
