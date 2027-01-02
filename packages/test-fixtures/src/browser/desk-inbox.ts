import { classifyKeyFocus } from "@easter-review-desk/desk-navigation/lib/screen-keys"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import { createInboxScreen, initialInboxFilter } from "@easter-review-desk/screen-inbox/inbox"
import type { TFunction } from "@easter-review-desk/translations/translations"
import { InboxFilter } from "@easter-review-desk/ui-inbox-toolbar/inbox-toolbar"
import { Schema, Struct } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html, HtmlSubscription } from "effect/ui/html"
import { badges, inboxLabels } from "./desk-labels.ts"
import { deskComparison } from "./desk-samples.ts"
import { deskSettings, type DeskSettings } from "./desk-settings.ts"
import { reviewExampleNow } from "./review-decisions.ts"

const InboxMessage = UiSchema.TaggedEnum({
  ChangedFilter: { filter: InboxFilter },
  ChangedIssue: { issue: Schema.NullOr(Schema.String) },
  ChangedWidth: { wide: Schema.Boolean },
  Opened: { reviewId: Schema.String },
})
const InboxEvents = UiSchema.TaggedEnum({
  OpenReview: { reviewId: Schema.String },
  ChangedIssue: { issue: Schema.NullOr(Schema.String) },
})

function filterByIssue(filter: InboxFilter, issue: string | null): InboxFilter {
  return issue === null ? Struct.omit(filter, ["issueKey"]) : { ...filter, issueKey: issue }
}

export function inboxView(translate: TFunction<"web">, settings: DeskSettings, page: Document) {
  const InboxScreen = createInboxScreen(() =>
    classifyKeyFocus(selector => Boolean(page.activeElement?.closest(selector)))
  )
  const labels = inboxLabels(translate)
  return Html.component({
    name: "InboxExample",
    props: Schema.Struct({ issue: Schema.NullOr(Schema.String), initialWide: Schema.Boolean }),
    model: Schema.Struct({ filter: InboxFilter, wide: Schema.Boolean }),
    message: InboxMessage,
    events: InboxEvents,
  }).make({
    init: $ => ({ filter: filterByIssue(initialInboxFilter, $.props.issue), wide: $.props.initialWide }),
    onPropsChange: (props, previous) => props.issue !== previous.issue
      ? InboxMessage.ChangedIssue({ issue: props.issue }) : undefined,
    update: {
      ChangedFilter: ($, { filter }) => $.evolve({ filter }).emit(InboxEvents.ChangedIssue({ issue: filter.issueKey ?? null })),
      ChangedIssue: ($, { issue }) => $.evolve({ filter: filterByIssue($.model.filter, issue) }),
      ChangedWidth: ($, { wide }) => $.evolve({ wide }),
      Opened: ($, { reviewId }) => $.emit(InboxEvents.OpenReview({ reviewId })),
    },
    subscriptions: () => [
      HtmlSubscription.onMediaQuery(settings.wideQuery, wide => InboxMessage.ChangedWidth({ wide })),
    ],
    view: (h, model) => InboxScreen(h, {
      reviews: deskComparison.reviews,
      issues: deskComparison.issues,
      filter: model.filter,
      wide: model.wide,
      layout: settings.inbox,
      labels,
      formatCount: total => translate("number", { value: total }),
      formatScreenshot: width => translate("navigation.screenshot", { width }),
      reviewBadges: review => badges(translate, review),
      formatWaiting: at => waitingLabel(at, reviewExampleNow, translate),
      popup: settings.popup,
      onEmit: {
        ChangedFilter: ({ filter }) => InboxMessage.ChangedFilter({ filter }),
        SelectedReview: () => undefined,
        RequestedOpenReview: ({ reviewId }) => InboxMessage.Opened({ reviewId }),
      },
    }),
  })
}

export async function inboxExample(language: Language, root: HTMLElement) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const settings = await deskSettings(root)
  return BrowserHost.mount(inboxView(translate, settings, root.ownerDocument), {
    issue: null, initialWide: root.ownerDocument.defaultView?.matchMedia(settings.wideQuery).matches ?? false,
  }, root, {
    onEmit: event => {
      if (event._tag === "OpenReview") root.dataset.review = event.reviewId
    },
  })
}
