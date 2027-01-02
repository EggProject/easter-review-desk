import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import {
  DecisionsTable,
  DecisionsTableEvents,
  DecisionsTableProps
} from "../src/decisions-table.ts"
import type {
  DecisionsTableLabels,
  DecisionsTableRow
} from "../src/decisions-table.ts"

const labels: DecisionsTableLabels = {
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
}

const firstDecision: Decision = {
  id: "D-0001",
  reviewId: "review-1",
  reviewTitle: "Payment summary",
  issueKey: "SHOP-101",
  sessionId: "session-134",
  outcome: "accepted-with-changes",
  optionLabel: "Compact layout",
  note: "Keep the summary visible\nSecond line",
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

const Harness = Html.component({
  name: "DecisionsTableHarness",
  props: DecisionsTableProps,
  model: Schema.Null,
  message: DecisionsTableEvents,
  events: DecisionsTableEvents
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  view: (h) =>
    DecisionsTable(h, {
      props: h.props,
      onEmit: {
        DecisionOpened: ({ decisionId }) =>
          DecisionsTableEvents.DecisionOpened({ decisionId })
      }
    })
})

const table = Locator.attr("data-slot", "table")
const tableContainer = Locator.attr("data-slot", "table-container")
const tableBody = Locator.attr("data-slot", "table-body")
const tableRows = Locator.inside(
  tableBody,
  Locator.attr("data-slot", "table-row")
)
const tableHeaders = Locator.inside(
  Locator.attr("data-slot", "table-header"),
  Locator.tag("th")
)

describe("DecisionsTable", () => {
  it.effect("renders the scrollable table, the seven headers and the formatted rows", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        rows: [firstRow, secondRow],
        labels
      })

      yield* play
        .expect(Locator.attr("data-slot", "scroll-area"))
        .toHaveAttribute("class", /review-desk-decisions-table/u)
      yield* play
        .expect(Locator.className("review-desk-decisions-table-width"))
        .toExist()
      yield* play
        .expect(tableContainer)
        .toExist()
      yield* play
        .expect(table)
        .toExist()
      yield* play
        .expect(tableHeaders)
        .toHaveCount(7)
      yield* play
        .expect(
          Locator.and(
            Locator.inside(
              Locator.attr("data-slot", "table-header"),
              Locator.tag("th")
            ),
            Locator.text(labels.identifier)
          )
        )
        .toHaveAttribute("scope", "col")
      yield* play
        .expect(tableRows)
        .toHaveCount(2)

      for (const label of [
        labels.identifier,
        labels.decision,
        labels.item,
        labels.issue,
        labels.session,
        labels.when,
        labels.note
      ]) {
        yield* play.expect(
          Locator.and(Locator.tag("th"), Locator.text(label))
        ).toExist()
      }

      const firstDetails = HtmlLocator.role("button", {
        name: firstRow.detailsLabel
      })
      yield* play
        .expect(firstDetails)
        .toHaveAttributes({
          type: "button",
          "data-slot": "button",
          "data-variant": "link",
          "data-size": "sm",
          "aria-label": firstRow.detailsLabel
        })
      yield* play
        .expect(firstDetails)
        .toHaveAttribute(
          "class",
          /review-desk-decisions-table-details/u
        )
      yield* play
        .expect(
          Locator.inside(firstDetails, Locator.tag("code"))
        )
        .toHaveText(firstDecision.id)
      yield* play
        .expect(
          Locator.and(
            Locator.inside(
              Locator.attr("data-slot", "table-body"),
              Locator.tag("td")
            ),
            Locator.text("Payment summary")
          )
        )
        .toExist()
      yield* play
        .expect(Locator.text("SHOP-101")).toExist()
      yield* play
        .expect(Locator.text("session-134")).toExist()
      yield* play
        .expect(Locator.text("2 minutes ago")).toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.className("review-desk-decisions-table-note"),
            Locator.text("Keep the summary visible")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(labels.outcomes["accepted-with-changes"])
          )
        )
        .toHaveAttribute("data-variant", "secondary")
      yield* play
        .expect(Locator.text(labels.outcomes["accepted-with-changes"] + firstRow.label)).toExist()
      yield* play
        .expect(
          Locator.inside(
            Locator.and(
              Locator.attr("data-slot", "table-row"),
              Locator.className("review-desk-decisions-table-row")
            ),
            Locator.text("Delivery date")
          )
        )
        .toExist()
      yield* play
        .expect(
          Locator.and(
            Locator.attr("data-slot", "badge"),
            Locator.text(labels.outcomes.rejected)
          )
        )
        .toExist()
      yield* play
        .expect(Locator.text(labels.outcomes.rejected + secondRow.label)).toExist()
      yield* play
        .expect(Locator.text("SHOP-102")).toExist()
      yield* play
        .expect(Locator.text("session-135")).toExist()
      yield* play
        .expect(Locator.text("15 minutes ago")).toExist()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("renders the empty state when there are no rows", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        rows: [],
        labels
      })

      yield* play
        .expect(Locator.attr("data-slot", "empty"))
        .toExist()
      yield* play
        .expect(
          Locator.attr("data-slot", "empty-title")
        )
        .toHaveText(labels.empty)
      yield* play
        .expect(table)
        .toHaveCount(0)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("focuses the row opener before reporting the opened decision", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        rows: [firstRow, secondRow],
        labels
      })
      const firstDetails = HtmlLocator.role("button", {
        name: firstRow.detailsLabel
      })
      const secondDetails = HtmlLocator.role("button", {
        name: secondRow.detailsLabel
      })
      const firstTitleCell = Locator.and(
        Locator.tag("td"),
        Locator.text(firstDecision.reviewTitle)
      )

      yield* play.click(firstTitleCell)
      yield* TestHost.settle
      yield* play.expect(firstDetails).toBeFocused()
      yield* play.expect(Locator.attr("data-slot", "scroll-area"))
        .toExist()

      yield* play.click(secondDetails)
      yield* TestHost.settle
      yield* play.expect(secondDetails).toBeFocused()

      expect(play.root.emitted).toStrictEqual([
        DecisionsTableEvents.DecisionOpened({
          decisionId: firstDecision.id
        }),
        DecisionsTableEvents.DecisionOpened({
          decisionId: secondDecision.id
        })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("switches to the empty state when the rows prop becomes empty", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        rows: [firstRow],
        labels
      })

      yield* play.expect(table).toExist()
      yield* play.expect(tableRows).toHaveCount(1)

      play.root.setProps({ rows: [], labels })
      yield* play.expect(table).toHaveCount(0)
      yield* play.expect(Locator.attr("data-slot", "empty-title"))
        .toHaveText(labels.empty)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))
})

describe("DecisionsTableEvents", () => {
  it("constructs the typed event with its field", () => {
    expect(
      DecisionsTableEvents.DecisionOpened({ decisionId: "D-0001" })
    ).toStrictEqual({ _tag: "DecisionOpened", decisionId: "D-0001" })
  })
})
