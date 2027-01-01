import type { TFunction } from "@easter-review-desk/translations/translations"
import { decisionNoteLines } from "@easter-review-desk/ui-decision-text/decision-text"
import { Schema } from "effect"

export const ExampleLabels = Schema.Struct({
  breadcrumb: Schema.NonEmptyString,
  inbox: Schema.NonEmptyString,
  decisions: Schema.NonEmptyString,
  initials: Schema.NonEmptyString,
  user: Schema.NonEmptyString,
  accepted: Schema.NonEmptyString,
  saved: Schema.NonEmptyString,
  comment: Schema.NonEmptyString,
  notes: Schema.Array(Schema.String),
  all: Schema.NonEmptyString,
  more: Schema.NonEmptyString,
  keys: Schema.NonEmptyString,
  enter: Schema.NonEmptyString,
  accept: Schema.NonEmptyString,
  change: Schema.NonEmptyString,
  current: Schema.NonEmptyString,
  email: Schema.NonEmptyString,
  loading: Schema.NonEmptyString,
  empty: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  description: Schema.NonEmptyString,
  close: Schema.NonEmptyString,
  sidebar: Schema.NonEmptyString,
  active: Schema.NonEmptyString,
})

export type ExampleLabels = typeof ExampleLabels.Type

export function exampleLabels(translate: TFunction<"web">): ExampleLabels {
  return {
    breadcrumb: translate("ui.breadcrumb"),
    inbox: translate("navigation.inbox"),
    decisions: translate("navigation.decisions"),
    initials: translate("author.initials"),
    user: translate("author.user"),
    accepted: translate("decision.accepted"),
    saved: translate("feedback.decisionSaved"),
    comment: translate("decision.comment"),
    notes: decisionNoteLines({ note: translate("decision.comment") }, translate),
    all: translate("navigation.all"),
    more: translate("ui.more"),
    keys: translate("navigation.keys.title"),
    enter: translate("key.enter"),
    accept: translate("decision.accept"),
    change: translate("editors.batch.change"),
    current: translate("editors.variants.current"),
    email: translate("signIn.email"),
    loading: translate("ui.loading"),
    empty: translate("submissions.empty"),
    title: translate("session.title"),
    description: translate("session.description"),
    close: translate("ui.close"),
    sidebar: translate("ui.sidebar"),
    active: translate("editors.batch.active"),
  }
}
