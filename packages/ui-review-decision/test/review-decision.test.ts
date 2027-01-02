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
  ReviewDecision,
  ReviewDecisionSummary,
  decisionProblem,
  outcomeLabel
} from "../src/review-decision.ts"
import type { ReviewDecisionLabels } from "../src/review-decision.ts"

const labels: ReviewDecisionLabels = {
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
  readonly status?: Review["status"]
  readonly decisionId?: string
  readonly kind?: "single" | "batch"
  readonly rounds?: Review["rounds"]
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
    question: "Is the layout right?",
    issueKey: "#134",
    sessionId: "session-134",
    page: "review",
    tags: [],
    status: overrides.status ?? "waiting-user",
    createdAt: "2026-01-01T00:00:00.000Z",
    rounds: overrides.rounds ?? [],
    options,
    markers: [],
    comments: [],
    ...(overrides.decisionId === undefined
      ? {}
      : { decisionId: overrides.decisionId })
  }
  if (overrides.kind === "batch") {
    return {
      ...base,
      kind: "batch",
      frames: [{ id: "frame-1", page: "home", shot }]
    }
  }
  return {
    ...base,
    kind: "single",
    sides: [{ id: "a", label: "Result", shots: [shot] }]
  }
}

interface DecisionOverrides {
  readonly id?: string
  readonly outcome?: Outcome
  readonly optionId?: string
  readonly optionLabel?: string
  readonly note?: string
}

const makeDecision = (overrides: DecisionOverrides = {}): Decision => ({
  id: overrides.id ?? "decision-1",
  reviewId: "review-1",
  reviewTitle: "Check the picture",
  issueKey: "#134",
  sessionId: "session-134",
  outcome: overrides.outcome ?? "accepted",
  ...(overrides.optionId === undefined
    ? {}
    : { optionId: overrides.optionId }),
  optionLabel: overrides.optionLabel ?? "Compact layout",
  note: overrides.note ?? "",
  at: "2026-01-01T00:10:00.000Z"
})

const HarnessMessage = UiSchema.TaggedEnum({
  ChangedDraftOption: { optionId: Schema.NullOr(Schema.String) },
  ChangedNote: { note: Schema.String },
  RequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  }
})

const HarnessEvents = UiSchema.TaggedEnum({
  ChangedOption: { optionId: Schema.NullOr(Schema.String) },
  ChangedNote: { note: Schema.String },
  RequestedDecision: {
    outcome: Outcome,
    note: Schema.String,
    optionId: Schema.optional(Schema.String)
  }
})

const HarnessProps = Schema.Struct({
  review: Review,
  controlledOptionId: Schema.optional(Schema.NullOr(Schema.String)),
  sending: Schema.optional(Schema.Boolean),
  blocked: Schema.optional(Schema.Boolean),
  decision: Schema.optional(Decision),
  summary: Schema.optional(ReviewDecisionSummary),
  statusLabel: Schema.optional(Schema.NonEmptyString)
})

const Harness = Html.component({
  name: "ReviewDecisionHarness",
  props: HarnessProps,
  model: Schema.Null,
  message: HarnessMessage,
  events: HarnessEvents
}).make({
  init: () => null,
  update: {
    ChangedDraftOption: ($, { optionId }) =>
      $.emit(HarnessEvents.ChangedOption({ optionId })),
    ChangedNote: ($, { note }) =>
      $.emit(HarnessEvents.ChangedNote({ note })),
    RequestedDecision: ($, { outcome, note, optionId }) =>
      $.emit(
        HarnessEvents.RequestedDecision({
          outcome,
          note,
          ...(optionId === undefined ? {} : { optionId })
        })
      )
  },
  view: (h) =>
    ReviewDraftProvider(h, {
      props: {
        ...(h.props.controlledOptionId === undefined
          ? {}
          : { optionId: h.props.controlledOptionId })
      },
      onEmit: {
        ChangedOption: ({ optionId }) =>
          HarnessMessage.ChangedDraftOption({ optionId })
      },
      view: () =>
        ReviewDecision(h, {
          props: {
            review: h.props.review,
            labels,
            statusLabel: h.props.statusLabel ?? "Waiting for an agent",
            ...(h.props.sending === undefined
              ? {}
              : { sending: h.props.sending }),
            ...(h.props.blocked === undefined
              ? {}
              : { blocked: h.props.blocked }),
            ...(h.props.decision === undefined
              ? {}
              : { decision: h.props.decision }),
            ...(h.props.summary === undefined
              ? {}
              : { summary: h.props.summary })
          },
          onEmit: {
            ChangedNote: ({ note }) =>
              HarnessMessage.ChangedNote({ note }),
            RequestedDecision: ({ outcome, note, optionId }) =>
              HarnessMessage.RequestedDecision({
                outcome,
                note,
                ...(optionId === undefined ? {} : { optionId })
              })
          }
        })
    })
})

const changedOption = (optionId: string | null) =>
  HarnessEvents.ChangedOption({ optionId })

const changedNote = (note: string) =>
  HarnessEvents.ChangedNote({ note })

const requestedDecision = (input: {
  readonly outcome: Outcome
  readonly note: string
  readonly optionId?: string
}) =>
  HarnessEvents.RequestedDecision({
    outcome: input.outcome,
    note: input.note,
    ...(input.optionId === undefined ? {} : { optionId: input.optionId })
  })

const LeaveHarnessProps = Schema.Struct({
  review: Review
})

const LeaveHarnessMessage = UiSchema.TaggedEnum({
  ReportedNote: { note: Schema.String },
  TriedLeave: {}
})

const LeaveHarnessEvents = UiSchema.TaggedEnum({
  Left: {}
})

const LeaveHarnessModel = Schema.Struct({
  noteReport: Schema.NullOr(Schema.String),
  asking: Schema.Boolean
})

const LeaveHarness = Html.component({
  name: "ReviewDecisionLeaveHarness",
  props: LeaveHarnessProps,
  model: LeaveHarnessModel,
  message: LeaveHarnessMessage,
  events: LeaveHarnessEvents
}).make({
  init: () => ({ noteReport: null, asking: false }),
  update: {
    ReportedNote: ($, { note }) => {
      const noteReport: string | null = note.trim() === "" ? null : "note"
      return $.evolve({ noteReport, asking: false })
    },
    TriedLeave: ($) =>
      $.model.noteReport === null
        ? $.evolve({ asking: false }).emit(LeaveHarnessEvents.Left())
        : $.evolve({ asking: true })
  },
  view: (h, model) =>
    ReviewDraftProvider(h, {
      props: {},
      view: () =>
        h.div(
          h.output.children(model.asking ? "ask" : "free"),
          h.button
            .attr("type", "button")
            .on("click", LeaveHarnessMessage.TriedLeave())
            .children("Open another review"),
          ReviewDecision(h, {
            props: {
              review: h.props.review,
              labels,
              statusLabel: "Waiting for an agent"
            },
            onEmit: {
              ChangedNote: ({ note }) =>
                LeaveHarnessMessage.ReportedNote({ note }),
              RequestedDecision: () => undefined
            }
          })
        )
    })
})

const acceptButton = HtmlLocator.role("button", { name: "Accept" })
const changeButton = HtmlLocator.role("button", { name: "Accept with changes" })
const rejectButton = HtmlLocator.role("button", { name: "Reject all" })
const noteField = HtmlLocator.role("textbox", {
  name: "Comment or requested change"
})
const optionsGroup = HtmlLocator.role("radiogroup", { name: "Options" })
const compactOption = HtmlLocator.role("radio", { name: /Compact layout/ })
const fullOption = HtmlLocator.role("radio", { name: "Full layout" })
const hintText = Locator.text(
  "Choose an option to accept. Add a comment to request changes or reject."
)
const leaveButton = HtmlLocator.role("button", {
  name: "Open another review"
})
const leaveStatus = Locator.tag("output")

describe("ReviewDecision", () => {
  it.effect("renders the options, recommended badge, note field and disabled buttons", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ options: optionFixtures })
      })

      yield* play.expect(optionsGroup).toExist()
      yield* play.expect(Locator.attr("data-slot", "field-legend"))
        .toHaveText("Options")
      yield* play.expect(optionsGroup).toHaveAttribute("aria-labelledby")
      yield* play.expect(compactOption).toHaveAttributes({
        "aria-checked": "false",
        role: "radio"
      })
      yield* play.expect(fullOption).toHaveAttributes({
        "aria-checked": "false",
        role: "radio"
      })
      yield* play.expect(compactOption).toHaveAttribute("aria-labelledby")
      yield* play.expect(compactOption).toHaveAttribute("aria-describedby")
      yield* play.expect(Locator.attr("data-slot", "field-label")).toHaveCount(3)
      yield* play.expect(Locator.attr("data-slot", "field-description"))
        .toHaveCount(2)
      yield* play.expect(Locator.text("Shows the short card")).toExist()
      yield* play.expect(Locator.text("Shows every field")).toExist()
      yield* play.expect(Locator.attr("data-slot", "badge"))
        .toHaveAttributes({
          "data-variant": "secondary",
          class: "review-desk-badge"
        })
      yield* play.expect(Locator.attr("data-slot", "badge"))
        .toHaveText("Recommended")
      yield* play.expect(noteField).toBeEnabled()
      yield* play.expect(noteField).toHaveValue("")
      yield* play.expect(acceptButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()
      yield* play.expect(hintText).toExist()
      yield* play.expect(HtmlLocator.role("alert")).toHaveCount(0)
      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("picks an option in the draft, reports it to the parent and enables accept", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ options: optionFixtures })
      })

      yield* play.click(compactOption)
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "true")
      yield* play.expect(fullOption).toHaveAttribute("aria-checked", "false")
      yield* play.expect(acceptButton).toBeEnabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()
      yield* play.expect(Locator.text("Add a comment to request changes or reject."))
        .toExist()

      yield* play.click(compactOption)
      yield* play.click(fullOption)
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "false")
      yield* play.expect(fullOption).toHaveAttribute("aria-checked", "true")
      yield* play.expect(acceptButton).toBeEnabled()

      expect(play.root.emitted).toStrictEqual([
        changedOption("compact"),
        changedOption("full")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("moves focus and picks an option with the arrow keys", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ options: optionFixtures })
      })

      yield* play.keydown(compactOption, "ArrowDown")
      yield* play.expect(fullOption).toBeFocused()
      yield* play.expect(fullOption).toHaveAttribute("aria-checked", "true")
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "false")
      yield* play.expect(acceptButton).toBeEnabled()

      yield* play.keydown(fullOption, "ArrowUp")
      yield* play.expect(compactOption).toBeFocused()
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "true")
      yield* play.expect(fullOption).toHaveAttribute("aria-checked", "false")

      expect(play.root.emitted).toStrictEqual([
        changedOption("full"),
        changedOption("compact")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports the accepted decision with the selected option and trimmed note", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ options: optionFixtures })
      })

      yield* play.click(compactOption)
      yield* play.type(noteField, "  keep this  ")
      yield* play.expect(noteField).toHaveValue("  keep this  ")
      yield* play.expect(changeButton).toBeEnabled()
      yield* play.expect(rejectButton).toBeEnabled()
      yield* play.click(acceptButton)

      expect(play.root.emitted).toStrictEqual([
        changedOption("compact"),
        changedNote("  keep this  "),
        requestedDecision({
          outcome: "accepted",
          note: "keep this",
          optionId: "compact"
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("requires a comment for a change or rejection and omits the option from a rejection", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ options: optionFixtures })
      })

      yield* play.click(compactOption)
      yield* play.type(noteField, "tighten the spacing")
      yield* play.expect(changeButton).toBeEnabled()
      yield* play.expect(rejectButton).toBeEnabled()
      yield* play.click(changeButton)

      yield* play.type(noteField, "")
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()
      yield* play.expect(acceptButton).toBeEnabled()

      yield* play.type(noteField, "   ")
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()

      yield* play.type(noteField, "not this one")
      yield* play.click(rejectButton)

      expect(play.root.emitted).toStrictEqual([
        changedOption("compact"),
        changedNote("tighten the spacing"),
        requestedDecision({
          outcome: "accepted-with-changes",
          note: "tighten the spacing",
          optionId: "compact"
        }),
        changedNote(""),
        changedNote("   "),
        changedNote("not this one"),
        requestedDecision({
          outcome: "rejected",
          note: "not this one"
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("accepts a review without options without an option id and rejects a blank comment", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview()
      })

      yield* play.expect(HtmlLocator.role("radiogroup")).toHaveCount(0)
      yield* play.expect(acceptButton).toBeEnabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()
      yield* play.expect(Locator.text("Choose an option to accept."))
        .toHaveCount(0)

      yield* play.type(noteField, "   ")
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()

      yield* play.type(noteField, "done")
      yield* play.expect(changeButton).toBeEnabled()
      yield* play.expect(rejectButton).toBeEnabled()
      yield* play.click(acceptButton)

      expect(play.root.emitted).toStrictEqual([
        changedNote("   "),
        changedNote("done"),
        requestedDecision({ outcome: "accepted", note: "done" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps every decision button disabled for a batch review", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ kind: "batch", options: optionFixtures })
      })

      yield* play.expect(optionsGroup).toExist()
      yield* play.expect(acceptButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()

      yield* play.click(compactOption)
      yield* play.type(noteField, "batch note")
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "true")
      yield* play.expect(acceptButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()
      yield* play.expect(Locator.text("Choose an option to accept."))
        .toHaveCount(0)
      yield* play.expect(Locator.text("Add a comment to request changes or reject."))
        .toHaveCount(0)

      expect(play.root.emitted).toStrictEqual([
        changedOption("compact"),
        changedNote("batch note")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("disables the note field and buttons while sending but keeps the option group usable", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ options: optionFixtures }),
        sending: true
      })

      yield* play.expect(noteField).toBeDisabled()
      yield* play.expect(acceptButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()

      yield* play.click(compactOption)
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "true")
      yield* play.expect(acceptButton).toBeDisabled()
      yield* play.expect(noteField).toBeDisabled()

      expect(play.root.emitted).toStrictEqual([changedOption("compact")])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("disables only the buttons while blocked and keeps the note and options editable", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ options: optionFixtures }),
        blocked: true
      })

      yield* play.expect(noteField).toBeEnabled()
      yield* play.expect(acceptButton).toBeDisabled()
      yield* play.expect(changeButton).toBeDisabled()
      yield* play.expect(rejectButton).toBeDisabled()

      yield* play.type(noteField, "blocked note")
      yield* play.expect(noteField).toHaveValue("blocked note")
      yield* play.click(compactOption)
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "true")
      yield* play.expect(acceptButton).toBeDisabled()

      expect(play.root.emitted).toStrictEqual([
        changedNote("blocked note"),
        changedOption("compact")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports a controlled draft pick to the parent and keeps the controlled option", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ options: optionFixtures }),
        controlledOptionId: "compact"
      })

      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "true")
      yield* play.expect(fullOption).toHaveAttribute("aria-checked", "false")
      yield* play.expect(acceptButton).toBeEnabled()

      yield* play.click(fullOption)
      yield* play.expect(compactOption).toHaveAttribute("aria-checked", "true")
      yield* play.expect(fullOption).toHaveAttribute("aria-checked", "false")
      yield* play.expect(acceptButton).toBeEnabled()

      expect(play.root.emitted).toStrictEqual([changedOption("full")])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("clears the note when the review changes and keeps it when only other props change", () =>
    Effect.gen(function*() {
      const review = makeReview({ options: optionFixtures })
      const renamed: Review = { ...review, title: "Renamed review" }
      const nextReview = makeReview({
        id: "review-2",
        options: optionFixtures
      })
      const play = yield* HtmlPlay.make(Harness, { review })

      yield* play.type(noteField, "first note")
      yield* play.expect(noteField).toHaveValue("first note")

      play.root.setProps({ review: renamed })
      yield* play.expect(noteField).toHaveValue("first note")

      play.root.setProps({ review: nextReview })
      yield* play.expect(noteField).toHaveValue("")
      expect(play.root.emitted).toStrictEqual([
        changedNote("first note"),
        changedNote("")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports the note draft to the leave guard and releases it when the note is blank", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(LeaveHarness, {
        review: makeReview()
      })

      yield* play.type(noteField, "  half written  ")
      yield* play.click(leaveButton)
      yield* play.expect(leaveStatus).toHaveText("ask")
      expect(play.root.emitted).toStrictEqual([])

      yield* play.type(noteField, "   ")
      yield* play.click(leaveButton)
      yield* play.expect(leaveStatus).toHaveText("free")
      expect(play.root.emitted).toStrictEqual([LeaveHarnessEvents.Left()])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("clears the note when the status leaves waiting-user and returns empty on the next waiting-user status", () =>
    Effect.gen(function*() {
      const roundOne = {
        n: 1,
        at: "2026-01-01T00:00:00.000Z",
        summary: "First pass"
      }
      const play = yield* HtmlPlay.make(LeaveHarness, {
        review: makeReview({ rounds: [roundOne] })
      })

      yield* play.type(noteField, "first round note")
      play.root.setProps({
        review: makeReview({ status: "waiting-agent", rounds: [roundOne] })
      })
      yield* play.expect(noteField).toHaveCount(0)
      yield* play.expect(HtmlLocator.role("alert")).toExist()
      yield* play.click(leaveButton)
      yield* play.expect(leaveStatus).toHaveText("free")
      expect(play.root.emitted).toStrictEqual([LeaveHarnessEvents.Left()])

      play.root.setProps({
        review: makeReview({ status: "waiting-user", rounds: [roundOne] })
      })
      yield* play.expect(noteField).toHaveValue("")

      yield* play.type(noteField, "second round note")
      yield* play.click(leaveButton)
      yield* play.expect(leaveStatus).toHaveText("ask")
      expect(play.root.emitted).toStrictEqual([LeaveHarnessEvents.Left()])

      yield* play.type(noteField, "")
      yield* play.click(leaveButton)
      yield* play.expect(leaveStatus).toHaveText("free")
      expect(play.root.emitted).toStrictEqual([
        LeaveHarnessEvents.Left(),
        LeaveHarnessEvents.Left()
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the note for the same round and clears it when a new round arrives", () =>
    Effect.gen(function*() {
      const roundOne = {
        n: 1,
        at: "2026-01-01T00:00:00.000Z",
        summary: "First pass"
      }
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ rounds: [roundOne] })
      })

      yield* play.type(noteField, "draft for round one")
      yield* play.expect(noteField).toHaveValue("draft for round one")

      play.root.setProps({
        review: makeReview({
          rounds: [{ ...roundOne, summary: "First pass edited" }]
        })
      })
      yield* play.expect(noteField).toHaveValue("draft for round one")

      play.root.setProps({
        review: makeReview({
          rounds: [
            { ...roundOne, summary: "First pass edited" },
            {
              n: 2,
              at: "2026-01-01T01:00:00.000Z",
              summary: "Second pass"
            }
          ]
        })
      })
      yield* play.expect(noteField).toHaveValue("")
      expect(play.root.emitted).toStrictEqual([
        changedNote("draft for round one"),
        changedNote("")
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the outcome label and the localized decision summary when the decision is known", () =>
    Effect.gen(function*() {
      const review = makeReview({
        status: "decided",
        decisionId: "decision-1",
        options: optionFixtures
      })
      const decision = makeDecision({
        id: "decision-1",
        outcome: "accepted-with-changes",
        optionId: "compact",
        optionLabel: "Compact layout",
        note: "Line one\nLine two"
      })
      const summary: ReviewDecisionSummary = {
        choice: "Compact layout",
        notes: ["Line one\nLine two", "Home, 800: fixed"],
        waiting: "2 minutes ago"
      }
      const play = yield* HtmlPlay.make(Harness, {
        review,
        decision,
        summary,
        statusLabel: "Decided"
      })

      yield* play.expect(HtmlLocator.role("alert")).toExist()
      yield* play.expect(Locator.attr("data-slot", "alert-title"))
        .toHaveText("Accepted with changes")
      const description = Locator.and(
        Locator.attr("data-slot", "alert-description"),
        Locator.className("review-desk-review-decision-summary-description")
      )
      yield* play.expect(description).toExist()
      yield* play.expect(Locator.inside(description, Locator.text("Compact layout")))
        .toExist()
      yield* play.expect(Locator.inside(description, Locator.tag("p")))
        .toHaveCount(2)
      yield* play.expect(
        Locator.inside(description, Locator.className("review-desk-decision-note"))
      ).toHaveCount(2)
      yield* play.expect(
        Locator.inside(description, Locator.text("Line one\nLine two"))
      ).toExist()
      yield* play.expect(
        Locator.inside(description, Locator.text("Home, 800: fixed"))
      ).toExist()
      yield* play.expect(Locator.inside(description, Locator.text("2 minutes ago")))
        .toExist()
      yield* play.expect(HtmlLocator.role("textbox")).toHaveCount(0)
      yield* play.expect(HtmlLocator.role("radiogroup")).toHaveCount(0)
      yield* play.expect(HtmlLocator.role("button")).toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the accepted outcome label and hides the summary without one", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ status: "decided", decisionId: "decision-1" }),
        decision: makeDecision({ id: "decision-1", outcome: "accepted" }),
        statusLabel: "Decided"
      })

      yield* play.expect(Locator.attr("data-slot", "alert-title"))
        .toHaveText("Accepted")
      yield* play.expect(Locator.attr("data-slot", "alert-description"))
        .toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("shows the rejected outcome label and its summary", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ status: "decided", decisionId: "decision-2" }),
        decision: makeDecision({
          id: "decision-2",
          outcome: "rejected",
          optionId: "full",
          optionLabel: "Full layout",
          note: "Not this"
        }),
        summary: {
          choice: "Full layout",
          notes: ["Not this"],
          waiting: "just now"
        },
        statusLabel: "Decided"
      })

      yield* play.expect(Locator.attr("data-slot", "alert-title"))
        .toHaveText("Rejected")
      yield* play.expect(Locator.inside(
        Locator.attr("data-slot", "alert-description"),
        Locator.text("just now")
      )).toExist()
      yield* play.expect(Locator.inside(
        Locator.attr("data-slot", "alert-description"),
        Locator.text("Not this")
      )).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("falls back to the review decision id when the decision is unknown", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ status: "decided", decisionId: "decision-9" }),
        decision: makeDecision({ id: "decision-1", outcome: "accepted" }),
        summary: {
          choice: "Compact layout",
          notes: ["Done"],
          waiting: "1 minute ago"
        },
        statusLabel: "Decided"
      })

      yield* play.expect(Locator.attr("data-slot", "alert-title"))
        .toHaveText("decision-9")
      yield* play.expect(Locator.attr("data-slot", "alert-description"))
        .toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("falls back to the status label when the review has no decision id", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        review: makeReview({ status: "waiting-agent" }),
        statusLabel: "Waiting for an agent"
      })

      yield* play.expect(Locator.attr("data-slot", "alert-title"))
        .toHaveText("Waiting for an agent")
      yield* play.expect(Locator.attr("data-slot", "alert-description"))
        .toHaveCount(0)
      yield* play.expect(HtmlLocator.role("textbox")).toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})

describe("review decision rules", () => {
  it("labels each outcome with the supplied translation", () => {
    expect(outcomeLabel("accepted", labels.outcomes)).toBe("Accepted")
    expect(outcomeLabel("accepted-with-changes", labels.outcomes)).toBe(
      "Accepted with changes"
    )
    expect(outcomeLabel("rejected", labels.outcomes)).toBe("Rejected")
  })

  it("refuses every decision for a batch review", () => {
    const review = makeReview({ kind: "batch", options: optionFixtures })
    expect(decisionProblem(review, {
      outcome: "accepted",
      optionId: "compact",
      note: "done"
    })).toBe("kind")
    expect(decisionProblem(review, {
      outcome: "accepted-with-changes",
      optionId: "compact",
      note: "done"
    })).toBe("kind")
    expect(decisionProblem(review, {
      outcome: "rejected",
      optionId: "missing",
      note: ""
    })).toBe("kind")
  })

  it("refuses an unknown option id before any other check", () => {
    const review = makeReview({ options: optionFixtures })
    expect(decisionProblem(review, {
      outcome: "accepted",
      optionId: "missing",
      note: ""
    })).toBe("option")
    expect(decisionProblem(review, {
      outcome: "accepted-with-changes",
      optionId: "missing",
      note: "edits"
    })).toBe("option")
    expect(decisionProblem(review, {
      outcome: "rejected",
      optionId: "missing",
      note: ""
    })).toBe("option")
  })

  it("requires an option for an accepted review that offers options", () => {
    const review = makeReview({ options: optionFixtures })
    expect(decisionProblem(review, {
      outcome: "accepted",
      note: "done"
    })).toBe("option")
    expect(decisionProblem(review, {
      outcome: "accepted",
      optionId: "compact",
      note: ""
    })).toBeUndefined()
    expect(decisionProblem(review, {
      outcome: "accepted-with-changes",
      optionId: "compact",
      note: "edits"
    })).toBeUndefined()
  })

  it("requires a non-blank comment for a change or rejection", () => {
    const review = makeReview({ options: optionFixtures })
    expect(decisionProblem(review, {
      outcome: "accepted-with-changes",
      optionId: "compact",
      note: ""
    })).toBe("note")
    expect(decisionProblem(review, {
      outcome: "accepted-with-changes",
      optionId: "compact",
      note: "   "
    })).toBe("note")
    expect(decisionProblem(review, {
      outcome: "rejected",
      note: "\n\t"
    })).toBe("note")
    expect(decisionProblem(review, {
      outcome: "rejected",
      note: "not this"
    })).toBeUndefined()
  })

  it("does not require a selected option when the review offers none", () => {
    const review = makeReview()
    expect(decisionProblem(review, {
      outcome: "accepted",
      note: ""
    })).toBeUndefined()
    expect(decisionProblem(review, {
      outcome: "accepted",
      note: "done"
    })).toBeUndefined()
    expect(decisionProblem(review, {
      outcome: "accepted-with-changes",
      note: "edits"
    })).toBeUndefined()
    expect(decisionProblem(review, {
      outcome: "accepted-with-changes",
      note: ""
    })).toBe("note")
    expect(decisionProblem(review, {
      outcome: "rejected",
      note: ""
    })).toBe("note")
  })

  it("still refuses an option id that the review does not offer when it has no options", () => {
    const review = makeReview()
    expect(decisionProblem(review, {
      outcome: "accepted",
      optionId: "compact",
      note: ""
    })).toBe("option")
  })
})
