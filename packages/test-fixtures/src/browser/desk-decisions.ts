import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { decisionLabel } from "@easter-review-desk/review-state/lib/decision-labels"
import { normalizeText, waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import {
  DecisionsScreen, initialDecisionsFilter, type DecisionsScreenLabels, type DecisionsScreenSelection,
} from "@easter-review-desk/screen-decisions/decisions"
import type { TFunction } from "@easter-review-desk/translations/translations"
import type { DecisionsTableRow } from "@easter-review-desk/ui-decisions-table/decisions-table"
import { DecisionsFilter, allDecisions } from "@easter-review-desk/ui-decisions-toolbar/decisions-toolbar"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { decisionComparison, deskComparison } from "./desk-samples.ts"
import { deskSettings, type DeskSettings } from "./desk-settings.ts"
import { reviewExampleNow } from "./review-decisions.ts"

function decisionLabels(translate: TFunction<"web">): DecisionsScreenLabels {
  const outcomes = {
    accepted: translate("decision.accepted"),
    "accepted-with-changes": translate("decision.changed"),
    rejected: translate("decision.rejected"),
  }
  return {
    screen: translate("navigation.decisions"),
    toolbar: {
      search: translate("navigation.decision.search"),
      issue: translate("navigation.issue"),
      allIssues: translate("navigation.decision.allIssues"),
      outcome: translate("navigation.decision.outcome"),
      all: translate("navigation.all"),
      accepted: translate("navigation.decision.accepted"),
      changes: translate("navigation.decision.changes"),
      rejected: translate("navigation.decision.rejected"),
    },
    table: {
      identifier: translate("navigation.decision.identifier"),
      decision: translate("navigation.decision.decision"),
      item: translate("navigation.decision.item"),
      issue: translate("navigation.issue"),
      session: translate("navigation.session"),
      when: translate("navigation.decision.when"),
      note: translate("navigation.decision.note"),
      empty: translate("navigation.decision.empty"),
      outcomes,
    },
    sheet: {
      title: translate("navigation.decision.title"),
      close: translate("navigation.close"),
      openItem: translate("navigation.decision.openItem"),
      outcomes,
    },
  }
}

export function decisionRows(translate: TFunction<"web">, filter: DecisionsFilter): DecisionsTableRow[] {
  const term = normalizeText(filter.query)
  return deskComparison.decisions
    .filter(decision =>
      (filter.issue === allDecisions || decision.issueKey === filter.issue) &&
      (filter.outcome === allDecisions || decision.outcome === filter.outcome) &&
      [decision.id, decision.reviewTitle, decision.optionLabel, decision.note].some(value =>
        normalizeText(value).includes(term)
      )
    )
    .map(decision => ({
      decision,
      label: decisionLabel(decision, translate),
      note: decision.note,
      waiting: waitingLabel(decision.at, reviewExampleNow, translate),
      detailsLabel: translate("navigation.decision.details", { id: decision.id }),
    }))
}

function decisionSelection(translate: TFunction<"web">, id: string | null, open: boolean): DecisionsScreenSelection | undefined {
  const decision = deskComparison.decisions.find(entry => entry.id === id)
  if (decision === undefined) return undefined
  return {
    open,
    detail: Schema.decodeUnknownSync(DecisionDetail)({ decision, round: decisionComparison.round }),
    text: { label: decisionLabel(decision, translate), notes: decision.note ? [decision.note] : [] },
  }
}

const DecisionsMessage = UiSchema.TaggedEnum({
  ChangedFilter: { filter: DecisionsFilter },
  Opened: { id: Schema.String },
  Closed: {},
  Settled: { open: Schema.Boolean },
  OpenReview: { reviewId: Schema.String, decisionId: Schema.String },
})
const DecisionsEvents = UiSchema.TaggedEnum({ OpenReview: { reviewId: Schema.String, decisionId: Schema.String } })

export function decisionsView(translate: TFunction<"web">, settings: DeskSettings) {
  const labels = decisionLabels(translate)
  const issues = new Map(deskComparison.decisions.map(({ issueKey }) => [issueKey, issueKey]))
  for (const { key, title } of deskComparison.issues) issues.set(key, title ? key + " · " + title : key)
  return Html.component({
    name: "DecisionsExample",
    model: Schema.Struct({ filter: DecisionsFilter, id: Schema.NullOr(Schema.String), open: Schema.Boolean }),
    message: DecisionsMessage,
    events: DecisionsEvents,
  }).make({
    init: () => ({ filter: initialDecisionsFilter, id: null, open: false }),
    update: {
      ChangedFilter: ($, { filter }) => $.evolve({ filter }),
      Opened: ($, { id }) => $.evolve({ id, open: true }),
      Closed: $ => $.evolve({ open: false }),
      Settled: ($, { open }) => open || $.model.open ? $.model : $.evolve({ id: null }),
      OpenReview: ($, { reviewId, decisionId }) => $.emit(DecisionsEvents.OpenReview({ reviewId, decisionId })),
    },
    view: (h, model) => DecisionsScreen(h, {
      busy: false,
      filter: model.filter,
      rows: decisionRows(translate, model.filter),
      issues: Array.from(issues, ([value, label]) => ({ value, label })),
      selection: decisionSelection(translate, model.id, model.open),
      labels,
      select: { ...settings.popup, ...settings.select },
      formatScreenshot: width => translate("navigation.screenshot", { width }),
      onEmit: {
        ChangedFilter: ({ filter }) => DecisionsMessage.ChangedFilter({ filter }),
        RequestedDecision: ({ decisionId }) => DecisionsMessage.Opened({ id: decisionId }),
        RequestedCloseDecision: () => DecisionsMessage.Closed(),
        SettledDecision: ({ open }) => DecisionsMessage.Settled({ open }),
        RequestedOpenReview: ({ reviewId, decisionId }) => DecisionsMessage.OpenReview({ reviewId, decisionId }),
      },
    }),
  })
}

export async function decisionsExample(language: Language, root: HTMLElement) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  return BrowserHost.mount(decisionsView(translate, await deskSettings(root)), {}, root)
}
