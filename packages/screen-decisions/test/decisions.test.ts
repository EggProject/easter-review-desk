import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { DialogDismissReason } from "effect/ui/kit"
import { Locator, TestHost } from "effect/ui/testing"
import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import { DecisionsTableRow } from "@easter-review-desk/ui-decisions-table/decisions-table"
import {
  DecisionsFilter,
  DecisionsIssueOption,
  DecisionsToolbarSelect
} from "@easter-review-desk/ui-decisions-toolbar/decisions-toolbar"
import {
  DecisionsScreen,
  DecisionsScreenEvents,
  DecisionsScreenLabels,
  DecisionsScreenSelection,
  initialDecisionsFilter
} from "../src/decisions.ts"

const labels: DecisionsScreenLabels = {
  screen: "Decisions",
  toolbar: {
    search: "Search decisions",
    issue: "Issue",
    allIssues: "All issues",
    outcome: "Outcome",
    all: "All",
    accepted: "Accepted",
    changes: "With changes",
    rejected: "Rejected"
  },
  table: {
    identifier: "Identifier",
    decision: "Decision",
    item: "Item",
    issue: "Issue",
    session: "Session",
    when: "When",
    note: "Note",
    empty: "No decisions yet",
    outcomes: {
      accepted: "Accepted",
      "accepted-with-changes": "Accepted with changes",
      rejected: "Rejected"
    }
  },
  sheet: {
    title: "Decision details",
    close: "Close",
    openItem: "Open item",
    outcomes: {
      accepted: "Accepted",
      "accepted-with-changes": "Accepted with changes",
      rejected: "Rejected"
    }
  }
}

const shot: Shot = {
  id: "shot-1",
  src: "/media/decision-diagram.svg",
  width: 800,
  measuredWidth: 800,
  height: 600,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
}

const firstDecision: Decision = {
  id: "D-0001",
  reviewId: "review-1",
  reviewTitle: "Payment summary",
  issueKey: "SHOP-101",
  sessionId: "session-134",
  outcome: "accepted-with-changes",
  optionLabel: "Compact layout",
  note: "Keep the summary visible",
  at: "2026-01-01T00:00:00.000Z"
}

const secondDecision: Decision = {
  id: "D-0002",
  reviewId: "review-2",
  reviewTitle: "Delivery date",
  issueKey: "SHOP-102",
  sessionId: "session-135",
  outcome: "rejected",
  optionLabel: "No option chosen",
  note: "",
  at: "2025-12-31T23:45:00.000Z"
}

const firstRow: DecisionsTableRow = {
  decision: firstDecision,
  label: "Compact layout",
  waiting: "2 minutes ago",
  note: "Keep the summary visible",
  detailsLabel: "Details for D-0001"
}

const secondRow: DecisionsTableRow = {
  decision: secondDecision,
  label: "No option chosen",
  waiting: "15 minutes ago",
  note: "",
  detailsLabel: "Details for D-0002"
}

const firstDetail: typeof DecisionDetail.Type = {
  decision: firstDecision,
  round: {
    n: 1,
    question: "Is the layout right?",
    kind: "single",
    options: [],
    markers: [],
    sides: [{ id: "a", label: "Result", shots: [shot] }]
  }
}

const issues: ReadonlyArray<DecisionsIssueOption> = [
  { value: "SHOP-101", label: "SHOP-101 · Card layout" },
  { value: "SHOP-102", label: "SHOP-102 · Delivery" }
]

const HarnessProps = Schema.Struct({
  initialFilter: DecisionsFilter,
  busy: Schema.Boolean,
  rows: Schema.optional(Schema.Array(DecisionsTableRow)),
  issues: Schema.Array(DecisionsIssueOption),
  labels: DecisionsScreenLabels,
  select: Schema.optional(DecisionsToolbarSelect),
  details: Schema.Array(DecisionDetail)
})
type HarnessProps = typeof HarnessProps.Type

const HarnessMessage = UiSchema.TaggedEnum({
  ChangedFilter: { filter: DecisionsFilter },
  SetFilter: { filter: DecisionsFilter },
  RequestedDecision: { decisionId: Schema.String },
  RequestedCloseDecision: { reason: DialogDismissReason },
  SettledDecision: { open: Schema.Boolean },
  RequestedOpenReview: {
    reviewId: Schema.String,
    decisionId: Schema.String
  }
})

const Harness = Html.component({
  name: "DecisionsScreenHarness",
  props: HarnessProps,
  model: Schema.Struct({
    filter: DecisionsFilter,
    selectedId: Schema.NullOr(Schema.String),
    open: Schema.Boolean
  }),
  message: HarnessMessage,
  events: DecisionsScreenEvents
}).make({
  init: ($) => ({
    filter: $.props.initialFilter,
    selectedId: null,
    open: false
  }),
  update: {
    ChangedFilter: ($, { filter }) =>
      $.evolve({ filter }).emit(
        DecisionsScreenEvents.ChangedFilter({ filter })
      ),
    SetFilter: ($, { filter }) => $.evolve({ filter }),
    RequestedDecision: ($, { decisionId }) =>
      $.evolve({ selectedId: decisionId, open: true }).emit(
        DecisionsScreenEvents.RequestedDecision({ decisionId })
      ),
    RequestedCloseDecision: ($, { reason }) =>
      $.evolve({ open: false }).emit(
        DecisionsScreenEvents.RequestedCloseDecision({ reason })
      ),
    SettledDecision: ($, { open }) =>
      $.emit(DecisionsScreenEvents.SettledDecision({ open })),
    RequestedOpenReview: ($, { reviewId, decisionId }) =>
      $.emit(
        DecisionsScreenEvents.RequestedOpenReview({
          reviewId,
          decisionId
        })
      )
  },
  view: (h, model) => {
    const detail = model.selectedId === null
      ? undefined
      : h.props.details.find(
          (entry) => entry.decision.id === model.selectedId
        )
    const selection: DecisionsScreenSelection | undefined =
      detail === undefined
        ? undefined
        : {
            open: model.open,
            detail,
            text: {
              label: detail.decision.optionLabel,
              notes: detail.decision.note === ""
                ? []
                : [detail.decision.note]
            }
          }
    return DecisionsScreen(h, {
      filter: model.filter,
      busy: h.props.busy,
      ...(h.props.rows === undefined ? {} : { rows: h.props.rows }),
      issues: h.props.issues,
      labels: h.props.labels,
      ...(h.props.select === undefined
        ? {}
        : { select: h.props.select }),
      ...(selection === undefined ? {} : { selection }),
      formatScreenshot: (width) => `Screenshot at ${String(width)} px`,
      resolveSvg: (resolvedShot) =>
        resolvedShot.src.toLowerCase().endsWith(".svg")
          ? { source: resolvedShot.src, url: "blob:decision-svg" }
          : undefined,
      onEmit: {
        ChangedFilter: ({ filter }) =>
          HarnessMessage.ChangedFilter({ filter }),
        RequestedDecision: ({ decisionId }) =>
          HarnessMessage.RequestedDecision({ decisionId }),
        RequestedCloseDecision: ({ reason }) =>
          HarnessMessage.RequestedCloseDecision({ reason }),
        SettledDecision: ({ open }) =>
          HarnessMessage.SettledDecision({ open }),
        RequestedOpenReview: ({ reviewId, decisionId }) =>
          HarnessMessage.RequestedOpenReview({
            reviewId,
            decisionId
          })
      }
    })
  }
})

const harnessProps = (
  extra: {
    readonly initialFilter?: DecisionsFilter
    readonly busy?: boolean
    readonly rows?: ReadonlyArray<DecisionsTableRow>
    readonly select?: DecisionsToolbarSelect
  } = {}
): HarnessProps => ({
  initialFilter: extra.initialFilter ?? initialDecisionsFilter,
  busy: extra.busy ?? false,
  ...(extra.rows === undefined ? {} : { rows: extra.rows }),
  issues: [...issues],
  labels,
  ...(extra.select === undefined ? {} : { select: extra.select }),
  details: [firstDetail]
})

const screen = Locator.className("review-desk-screen-decisions")
const searchbox = HtmlLocator.role("searchbox", {
  name: labels.toolbar.search
})
const issueTrigger = HtmlLocator.role("combobox", {
  name: labels.toolbar.issue
})
const dialog = HtmlLocator.role("dialog", {
  name: labels.sheet.title
})
const detailsButton = HtmlLocator.role("button", {
  name: firstRow.detailsLabel
})
const openItem = HtmlLocator.role("button", {
  name: labels.sheet.openItem
})
const closeSheet = HtmlLocator.role("button", {
  name: labels.sheet.close
})
const firstTitleCell = Locator.and(
  Locator.tag("td"),
  Locator.text(firstDecision.reviewTitle)
)

describe("DecisionsScreen", () => {
  it.effect("renders the labeled section, keeps the table absent until rows arrive and reflects busy", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({ busy: true })
      )

      yield* play.expect(screen).toExist()
      yield* play.expect(
        Locator.and(
          Locator.tag("section"),
          Locator.attr("aria-label", labels.screen)
        )
      ).toExist()
      yield* play.expect(searchbox).toExist()
      yield* play.expect(issueTrigger).toExist()
      yield* play.expect(Locator.attr("data-slot", "table")).toHaveCount(0)
      yield* play.expect(Locator.attr("aria-busy")).toHaveAttribute(
        "aria-busy",
        "true"
      )

      play.root.setProps(
        harnessProps({
          busy: false,
          rows: [firstRow, secondRow]
        })
      )
      yield* play.expect(Locator.attr("aria-busy")).toHaveAttribute(
        "aria-busy",
        "false"
      )
      yield* play.expect(Locator.attr("data-slot", "table")).toExist()
      yield* play.expect(detailsButton).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("merges query, issue and outcome filter changes and clearing into one filter", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({ rows: [firstRow, secondRow] })
      )

      yield* play.type(searchbox, "payment")
      yield* play.expect(searchbox).toHaveValue("payment")

      yield* play.click(issueTrigger)
      const firstIssue = HtmlLocator.role("option", {
        name: issues[0]?.label ?? ""
      })
      yield* play.click(firstIssue)
      yield* play.expect(Locator.attr("data-slot", "select-value"))
        .toHaveText(issues[0]?.label ?? "")

      yield* play.click(
        HtmlLocator.role("button", { name: labels.toolbar.rejected })
      )
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.toolbar.rejected })
      ).toHaveAttribute("aria-pressed", "true")

      yield* play.type(searchbox, "")
      yield* play.expect(searchbox).toHaveValue("")

      expect(play.root.emitted).toStrictEqual([
        DecisionsScreenEvents.ChangedFilter({
          filter: {
            query: "payment",
            issue: "all",
            outcome: "all"
          }
        }),
        DecisionsScreenEvents.ChangedFilter({
          filter: {
            query: "payment",
            issue: "SHOP-101",
            outcome: "all"
          }
        }),
        DecisionsScreenEvents.ChangedFilter({
          filter: {
            query: "payment",
            issue: "SHOP-101",
            outcome: "rejected"
          }
        }),
        DecisionsScreenEvents.ChangedFilter({
          filter: {
            query: "",
            issue: "SHOP-101",
            outcome: "rejected"
          }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("starts with the active filter the parent owns and follows external filter changes", () =>
    Effect.gen(function*() {
      const activeFilter: DecisionsFilter = {
        query: "payment",
        issue: "SHOP-101",
        outcome: "rejected"
      }
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({
          initialFilter: activeFilter,
          rows: [firstRow, secondRow]
        })
      )

      yield* play.expect(searchbox).toHaveValue("payment")
      yield* play.expect(Locator.attr("data-slot", "select-value"))
        .toHaveText(issues[0]?.label ?? "")
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.toolbar.rejected })
      ).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.toolbar.accepted })
      ).toHaveAttribute("aria-pressed", "false")
      expect(play.root.emitted).toStrictEqual([])

      const externalFilter: DecisionsFilter = {
        query: "",
        issue: "SHOP-102",
        outcome: "accepted"
      }
      play.root.send(HarnessMessage.SetFilter({ filter: externalFilter }))

      yield* play.expect(searchbox).toHaveValue("")
      yield* play.expect(Locator.attr("data-slot", "select-value"))
        .toHaveText(issues[1]?.label ?? "")
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.toolbar.accepted })
      ).toHaveAttribute("aria-pressed", "true")
      yield* play.expect(
        HtmlLocator.role("button", { name: labels.toolbar.rejected })
      ).toHaveAttribute("aria-pressed", "false")

      yield* play.type(searchbox, "card")
      expect(play.root.emitted).toStrictEqual([
        DecisionsScreenEvents.ChangedFilter({
          filter: {
            query: "card",
            issue: "SHOP-102",
            outcome: "accepted"
          }
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("opens the selected decision sheet, reports opening its review and closes from the sheet button or the backdrop", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({ rows: [firstRow, secondRow] })
      )

      yield* play.expect(dialog).toBeAbsent()
      yield* play.click(firstTitleCell)
      yield* TestHost.settle

      yield* play.expect(dialog).toExist()
      yield* play.expect(
        Locator.and(
          Locator.tag("h2"),
          Locator.text(firstDecision.reviewTitle)
        )
      ).toExist()
      yield* play.expect(
        Locator.and(
          Locator.tag("p"),
          Locator.text(firstDetail.round.question)
        )
      ).toExist()
      yield* play.expect(
        Locator.and(
          Locator.attr("data-slot", "badge"),
          Locator.text(labels.sheet.outcomes["accepted-with-changes"])
        )
      ).toExist()
      yield* play.expect(
        Locator.className("review-desk-decision-sheet-label")
      ).toHaveText(firstRow.label)
      yield* play.expect(
        Locator.className("review-desk-decision-note")
      ).toHaveText("Keep the summary visible")
      yield* play.expect(Locator.tag("img")).toHaveAttributes({
        class: "review-desk-archived-thumbnail",
        src: "blob:decision-svg",
        alt: "Screenshot at 800 px"
      })

      yield* play.click(openItem)
      yield* play.expect(dialog).toExist()

      yield* play.click(closeSheet)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(detailsButton).toBeEnabled()

      yield* play.click(detailsButton)
      yield* TestHost.settle
      yield* play.expect(dialog).toExist()
      yield* play.click(Locator.attr("data-slot", "sheet-overlay"))
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(detailsButton).toBeEnabled()

      expect(play.root.emitted).toStrictEqual([
        DecisionsScreenEvents.RequestedDecision({
          decisionId: firstDecision.id
        }),
        DecisionsScreenEvents.RequestedOpenReview({
          reviewId: firstDecision.reviewId,
          decisionId: firstDecision.id
        }),
        DecisionsScreenEvents.RequestedCloseDecision({
          reason: "close-press"
        }),
        DecisionsScreenEvents.RequestedDecision({
          decisionId: firstDecision.id
        }),
        DecisionsScreenEvents.RequestedCloseDecision({
          reason: "outside-press"
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("shows the table empty state for an empty result and no sheet without a selection", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Harness,
        harnessProps({ rows: [] })
      )

      yield* play.expect(Locator.attr("data-slot", "empty-title"))
        .toHaveText(labels.table.empty)
      yield* play.expect(Locator.attr("data-slot", "table")).toHaveCount(0)
      yield* play.expect(dialog).toBeAbsent()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})

describe("DecisionsScreenEvents", () => {
  it("constructs the typed events and the initial filter", () => {
    expect(initialDecisionsFilter).toStrictEqual({
      query: "",
      issue: "all",
      outcome: "all"
    })
    expect(
      DecisionsScreenEvents.ChangedFilter({
        filter: initialDecisionsFilter
      })
    ).toStrictEqual({
      _tag: "ChangedFilter",
      filter: initialDecisionsFilter
    })
    expect(
      DecisionsScreenEvents.RequestedDecision({ decisionId: "D-0001" })
    ).toStrictEqual({
      _tag: "RequestedDecision",
      decisionId: "D-0001"
    })
    expect(
      DecisionsScreenEvents.RequestedCloseDecision({
        reason: "outside-press"
      })
    ).toStrictEqual({
      _tag: "RequestedCloseDecision",
      reason: "outside-press"
    })
    expect(DecisionsScreenEvents.SettledDecision({ open: true }))
      .toStrictEqual({ _tag: "SettledDecision", open: true })
    expect(
      DecisionsScreenEvents.RequestedOpenReview({
        reviewId: "review-1",
        decisionId: "D-0001"
      })
    ).toStrictEqual({
      _tag: "RequestedOpenReview",
      reviewId: "review-1",
      decisionId: "D-0001"
    })
  })
})
