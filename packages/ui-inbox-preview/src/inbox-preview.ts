import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Review } from "@easter-review-desk/domain-schemas/review"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  InboxBadges,
  InboxBadgesLabels
} from "@easter-review-desk/ui-inbox-badges/inbox-badges"
import {
  Item,
  ItemContent,
  ItemGroup,
  ItemTitle
} from "@easter-review-desk/ui-item/item"
import { Kbd } from "@easter-review-desk/ui-kbd/kbd"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"

const CLASSES = {
  root: "review-desk-inbox-preview",
  scroll: "review-desk-inbox-preview-scroll",
  header: "review-desk-inbox-preview-header",
  title: "review-desk-inbox-preview-title",
  question: "review-desk-inbox-preview-question",
  screenshots: "review-desk-inbox-preview-screenshots",
  screenshot: "review-desk-inbox-preview-screenshot",
  options: "review-desk-inbox-preview-options",
  optionDescription: "review-desk-inbox-preview-option-description",
  latest: "review-desk-inbox-preview-latest",
  latestTitle: "review-desk-inbox-preview-latest-title",
  note: "review-desk-inbox-preview-note",
  waiting: "review-desk-inbox-preview-waiting",
  open: "review-desk-inbox-preview-open",
  openKey: "review-desk-inbox-preview-open-key",
  srOnly: "review-desk-inbox-preview-sr-only"
} as const

const ENTER_KEY = "⏎"
const RECOMMENDED_BADGE_VARIANT = "secondary"

/**
 * One preview image of the selected review, already chosen by the caller
 * from the review's shots and localized with its translated alt text.
 */
export const InboxPreviewScreenshot = Schema.Struct({
  id: Schema.String,
  src: Schema.String,
  alt: Schema.NonEmptyString
})
export type InboxPreviewScreenshot = typeof InboxPreviewScreenshot.Type

/**
 * Every localized text the caller supplies to the preview: the accessible
 * name of the section, the options group label, the recommended badge, the
 * latest note heading, the open button and its Enter hint, and the badge
 * labels of the displayed review.
 */
export const InboxPreviewLabels = Schema.Struct({
  preview: Schema.NonEmptyString,
  options: Schema.NonEmptyString,
  recommended: Schema.NonEmptyString,
  latestNote: Schema.NonEmptyString,
  open: Schema.NonEmptyString,
  enter: Schema.NonEmptyString,
  badges: InboxBadgesLabels
})
export type InboxPreviewLabels = typeof InboxPreviewLabels.Type

export const InboxPreviewProps = Schema.Struct({
  review: Review,
  labels: InboxPreviewLabels,
  screenshots: Schema.Array(InboxPreviewScreenshot),
  latestWaiting: Schema.optional(Schema.NonEmptyString)
})
export type InboxPreviewProps = typeof InboxPreviewProps.Type

/**
 * The intents of the preview: opening the selected review and filtering the
 * inbox by its issue or session. The parent performs them; the component
 * starts no network request itself.
 */
export const InboxPreviewEvents = UiSchema.TaggedEnum({
  RequestedOpenReview: { reviewId: Schema.String },
  RequestedIssueFilter: { issueKey: Schema.String },
  RequestedSessionFilter: { sessionId: Schema.String }
})
export type InboxPreviewEvents = typeof InboxPreviewEvents.Type

const InboxPreviewMessage = UiSchema.TaggedEnum({
  PressedOpen: {},
  RequestedIssueFilter: { issueKey: Schema.String },
  RequestedSessionFilter: { sessionId: Schema.String }
})

/**
 * The preview of the selected inbox review: the title and status badges, the
 * question, the prepared preview screenshots, the options with the
 * recommended badge, the newest comment with its waiting text and the open
 * button with its Enter hint. The badges are the public `InboxBadges`
 * component and report issue and session filter intents, which the preview
 * forwards together with the open request. Every text comes from the caller;
 * the component starts no network request.
 */
export const InboxPreview = Html.component({
  name: "InboxPreview",
  props: InboxPreviewProps,
  model: Schema.Struct({}),
  message: InboxPreviewMessage,
  events: InboxPreviewEvents
}).make({
  init: ($) => $.set({}),
  update: {
    PressedOpen: ($) =>
      $.emit(
        InboxPreviewEvents.RequestedOpenReview({ reviewId: $.props.review.id })
      ),
    RequestedIssueFilter: ($, { issueKey }) =>
      $.emit(InboxPreviewEvents.RequestedIssueFilter({ issueKey })),
    RequestedSessionFilter: ($, { sessionId }) =>
      $.emit(InboxPreviewEvents.RequestedSessionFilter({ sessionId }))
  },
  view: (h) => {
    const props = h.props
    const review = props.review
    const labels = props.labels
    const newest = review.comments.at(-1)

    return h.section
      .class(CLASSES.root)
      .attr("aria-label", labels.preview)
      .children(
        ScrollArea(h, {
          class: CLASSES.scroll,
          children: [
            h.header.class(CLASSES.header).children(
              h.h2.class(CLASSES.title).children(review.title),
              InboxBadges(h, {
                props: {
                  review,
                  labels: labels.badges,
                  interactive: true
                },
                onEmit: {
                  RequestedIssueFilter: ({ issueKey }) =>
                    InboxPreviewMessage.RequestedIssueFilter({ issueKey }),
                  RequestedSessionFilter: ({ sessionId }) =>
                    InboxPreviewMessage.RequestedSessionFilter({ sessionId })
                }
              })
            ),
            h.p.class(CLASSES.question).children(review.question),
            props.screenshots.length === 0
              ? undefined
              : h.div.class(CLASSES.screenshots).children(
                props.screenshots.map((screenshot) =>
                  h.img
                    .key(screenshot.id)
                    .class(CLASSES.screenshot)
                    .attr("src", screenshot.src)
                    .attr("alt", screenshot.alt)
                )
              ),
            review.options.length === 0
              ? undefined
              : ItemGroup(h)
                .class(CLASSES.options)
                .attr("role", "group")
                .attr("aria-label", labels.options)
                .children(
                  review.options.map((option) =>
                    Item(h, { variant: "outline" })
                      .key(option.id)
                      .attr("role", undefined)
                      .children(
                        ItemContent(h).children(
                          ItemTitle(h).children(option.label),
                          h.p
                            .class(CLASSES.optionDescription)
                            .children(option.description)
                        ),
                        option.recommended
                          ? Badge(h, RECOMMENDED_BADGE_VARIANT)
                            .children(labels.recommended)
                          : undefined
                      )
                  )
                ),
            newest === undefined
              ? undefined
              : h.div.class(CLASSES.latest).children(
                h.h3.class(CLASSES.latestTitle).children(labels.latestNote),
                h.p.class(CLASSES.note).children(newest.text),
                props.latestWaiting === undefined
                  ? undefined
                  : h.p.class(CLASSES.waiting).children(props.latestWaiting)
              ),
            Button(h, { onPress: InboxPreviewMessage.PressedOpen() })
              .class(CLASSES.open)
              .children(
                labels.open + " ",
                Kbd(h)
                  .attr("data-icon", "inline-end")
                  .class(CLASSES.openKey)
                  .children(
                    h.span
                      .attr("aria-hidden", "true")
                      .children(ENTER_KEY),
                    h.span.class(CLASSES.srOnly).children(labels.enter)
                  )
              )
          ]
        })
      )
  }
})
