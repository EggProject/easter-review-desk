import { Schema } from "effect"
import { Command as EffectCommand, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Avatar } from "@easter-review-desk/ui-avatar/avatar"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Field,
  FieldGroup,
  FieldLabel
} from "@easter-review-desk/ui-field/field"
import {
  Item,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from "@easter-review-desk/ui-item/item"
import { Textarea } from "@easter-review-desk/ui-textarea/textarea"
import { Tooltip } from "@easter-review-desk/ui-tooltip/tooltip"
import {
  commentEntriesInOrder,
  ReviewCommentEntry,
  ReviewRoundEntry,
  roundEntriesInOrder
} from "./history.ts"

export {
  commentEntriesInOrder,
  ReviewCommentEntry,
  ReviewRoundDecision,
  ReviewRoundEntry,
  roundEntriesInOrder
} from "./history.ts"

const CLASSES = {
  comments: "review-desk-review-details-comments",
  commentsList: "review-desk-review-details-comments-list",
  commentContent: "review-desk-review-details-comment-content",
  commentText: "review-desk-review-details-comment-text",
  commentForm: "review-desk-review-details-comment-form",
  commentLabel: "review-desk-review-details-comment-label",
  info: "review-desk-review-details-info",
  infoButton: "review-desk-review-details-info-button",
  infoIcon: "review-desk-review-details-info-icon",
  botIcon: "review-desk-review-details-bot-icon",
  agentAvatar: "review-desk-review-details-agent-avatar",
  srOnly: "review-desk-review-details-sr-only",
  rounds: "review-desk-review-details-rounds",
  roundContent: "review-desk-review-details-round-content",
  roundRow: "review-desk-review-details-round-row",
  roundBody: "review-desk-review-details-round-body",
  roundDecision: "review-desk-review-details-round-decision",
  mutedText: "review-desk-review-details-muted-text",
  text: "review-desk-review-details-text",
  facts: "review-desk-review-details-facts",
  fact: "review-desk-review-details-fact",
  factLabel: "review-desk-review-details-fact-label",
  factValue: "review-desk-review-details-fact-value",
  tags: "review-desk-review-details-tags"
} as const

const ICON_ATTRIBUTES = {
  xmlns: "http://www.w3.org/2000/svg",
  width: "24",
  height: "24",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const

const INFO_ICON_ATTRIBUTES = {
  ...ICON_ATTRIBUTES,
  "data-icon": "inline-start"
} as const

const BOT_HEAD_PATH = "M12 8V4H8"
const BOT_RECT_ATTRIBUTES = {
  width: "16",
  height: "12",
  x: "4",
  y: "8",
  rx: "2"
} as const
const BOT_LEFT_PATH = "M2 14h2"
const BOT_RIGHT_PATH = "M20 14h2"
const BOT_RIGHT_EYE_PATH = "M15 13v2"
const BOT_LEFT_EYE_PATH = "M9 13v2"
const INFO_CIRCLE_ATTRIBUTES = {
  cx: "12",
  cy: "12",
  r: "10"
} as const
const INFO_TOP_PATH = "M12 16v-4"
const INFO_DOT_PATH = "M12 8h.01"
const INFO_BUTTON_VARIANT = "ghost"
const INFO_BUTTON_SIZE = "icon-xs"
const COMMENT_AVATAR_KEY = "comment-"
const ROUND_AVATAR_KEY = "round-"
const AGENT_AVATAR_SUFFIX = "-agent"
const USER_AVATAR_SUFFIX = "-user"

const BOT_CLASS = "lucide lucide-bot " + CLASSES.botIcon
const INFO_CLASS = "lucide lucide-info " + CLASSES.infoIcon
const NOTE_REFERENCE = "ReviewCommentsNote"
const NOTE_IDENTIFIER = "comment"
const COMMENT_BADGE_VARIANT = "secondary"
const TAG_BADGE_VARIANT = "outline"

const botIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg.class(BOT_CLASS).attrs(ICON_ATTRIBUTES).children(
    h.path.attr("d", BOT_HEAD_PATH),
    h.rect.attrs(BOT_RECT_ATTRIBUTES),
    h.path.attr("d", BOT_LEFT_PATH),
    h.path.attr("d", BOT_RIGHT_PATH),
    h.path.attr("d", BOT_RIGHT_EYE_PATH),
    h.path.attr("d", BOT_LEFT_EYE_PATH)
  )

const infoIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(INFO_CLASS)
    .attrs(INFO_ICON_ATTRIBUTES)
    .children(
      h.circle.attrs(INFO_CIRCLE_ATTRIBUTES),
      h.path.attr("d", INFO_TOP_PATH),
      h.path.attr("d", INFO_DOT_PATH)
    )

/**
 * The localized labels of the author avatars: the accessible name of an
 * agent and of the user, and the user's initials shown in the fallback.
 */
export const ReviewAuthorLabels = Schema.Struct({
  agent: Schema.NonEmptyString,
  user: Schema.NonEmptyString,
  initials: Schema.NonEmptyString
})
export type ReviewAuthorLabels = typeof ReviewAuthorLabels.Type

/**
 * The optional pixel offsets of the comment tooltip from the caller's
 * configuration, matching the shared popup settings.
 */
export const ReviewDetailsPopup = Schema.Struct({
  sideOffset: Schema.optional(Schema.Number),
  alignOffset: Schema.optional(Schema.Number)
})
export type ReviewDetailsPopup = typeof ReviewDetailsPopup.Type

/**
 * The localized texts the caller supplies to the comments panel. The package
 * carries no translations.
 */
export const ReviewCommentsLabels = Schema.Struct({
  addComment: Schema.NonEmptyString,
  commentScope: Schema.NonEmptyString,
  commentHint: Schema.NonEmptyString,
  send: Schema.NonEmptyString,
  author: ReviewAuthorLabels
})
export type ReviewCommentsLabels = typeof ReviewCommentsLabels.Type

export const ReviewCommentsProps = Schema.Struct({
  comments: Schema.Array(ReviewCommentEntry),
  labels: ReviewCommentsLabels,
  text: Schema.String,
  sending: Schema.optional(Schema.Boolean),
  popup: Schema.optional(ReviewDetailsPopup)
})
export type ReviewCommentsProps = typeof ReviewCommentsProps.Type

/**
 * The intents of the comments panel: the controlled text changed, or the
 * reviewer asked to submit the trimmed comment. The parent records the
 * comment and reports the result; the panel sends no request itself.
 */
export const ReviewCommentsEvents = UiSchema.TaggedEnum({
  ChangedComment: { text: Schema.String },
  RequestedComment: { text: Schema.String }
})
export type ReviewCommentsEvents = typeof ReviewCommentsEvents.Type

const ReviewCommentsMessage = UiSchema.TaggedEnum({
  ChangedComment: { text: Schema.String },
  SubmittedComment: {},
  EndedSending: {}
})

const CommentNote = Html.ref(NOTE_REFERENCE, "textarea")

const focusCommentNote = HtmlCommand.Focus.make({ ref: CommentNote }).pipe(
  EffectCommand.asNoop
)

const authorAvatar = <Msg>(
  h: Html.H<Msg>,
  key: string,
  author: ReviewCommentEntry["author"],
  labels: ReviewAuthorLabels
) => {
  const agent = author === "agent"
  return [
    Avatar<Msg>(h, {
      key,
      props: {},
      view: (avatar) => {
        const fallback = avatar.fallback(h.span)
        return avatar.root(h.span).children(
          fallback === undefined
            ? undefined
            : (agent ? fallback.class(CLASSES.agentAvatar) : fallback)
                .attr("aria-hidden", "true")
                .children(agent ? botIcon(h) : labels.initials)
        )
      }
    }),
    h.span
      .class(CLASSES.srOnly)
      .children(agent ? labels.agent : labels.user)
  ]
}

/**
 * The comments list and the new-comment form of a review. The comments are
 * ordered oldest first by their timestamps; the caller supplies their already
 * localized waiting texts. The text is controlled: every edit emits
 * `ChangedComment`, and submitting the form with a nonblank text while not
 * sending emits `RequestedComment` with the trimmed text. After the parent
 * ends sending (`sending` turns from true to false), focus returns to the
 * comment field. The panel performs no network request and clears no text
 * itself.
 */
export const ReviewComments = Html.component({
  name: "ReviewComments",
  props: ReviewCommentsProps,
  model: Schema.Struct({}),
  message: ReviewCommentsMessage,
  events: ReviewCommentsEvents
}).make({
  init: ($) => $.set({}),
  onPropsChange: (props, previous) =>
    previous.sending === true && props.sending !== true
      ? ReviewCommentsMessage.EndedSending()
      : undefined,
  update: {
    ChangedComment: ($, { text }) =>
      $.emit(ReviewCommentsEvents.ChangedComment({ text })),
    SubmittedComment: ($) => {
      const text = $.props.text.trim()
      if (text === "" || $.props.sending === true) return $.model
      return $.emit(ReviewCommentsEvents.RequestedComment({ text }))
    },
    EndedSending: ($) => $.run(focusCommentNote)
  },
  view: (h) => {
    const props = h.props
    const labels = props.labels
    const sending = props.sending === true
    const popup = props.popup
    const fieldId = h.id(NOTE_IDENTIFIER)
    const canSend = !sending && props.text.trim() !== ""

    return h.div.class(CLASSES.comments).children(
      ItemGroup(h).class(CLASSES.commentsList).children(
        commentEntriesInOrder(props.comments).map((comment) =>
          Item(h, { variant: "outline", size: "sm" })
            .key(comment.id)
            .children(
              ItemMedia(h).children(
                authorAvatar(
                  h,
                  COMMENT_AVATAR_KEY + comment.id,
                  comment.author,
                  labels.author
                )
              ),
              ItemContent(h).class(CLASSES.commentContent).children(
                ItemTitle(h).children(comment.waiting),
                h.p.class(CLASSES.commentText).children(comment.text)
              )
            )
        )
      ),
      h.form
        .class(CLASSES.commentForm)
        .on("submit", () =>
          canSend ? ReviewCommentsMessage.SubmittedComment() : undefined
        )
        .children(
          FieldGroup(h).children(
            Field(h, { disabled: sending }).children(
              h.div.class(CLASSES.commentLabel).children(
                FieldLabel(h, { htmlFor: fieldId }).children(
                  labels.addComment
                ),
                Tooltip(h, {
                  props: {
                    ...(popup?.sideOffset === undefined
                      ? {}
                      : { sideOffset: popup.sideOffset }),
                    ...(popup?.alignOffset === undefined
                      ? {}
                      : { alignOffset: popup.alignOffset })
                  },
                  view: (tooltip) =>
                    h.span.class(CLASSES.info).children(
                      tooltip.trigger(
                        Button(h, { props: { type: "button" } })
                          .class(CLASSES.infoButton)
                          .attr("data-variant", INFO_BUTTON_VARIANT)
                          .attr("data-size", INFO_BUTTON_SIZE)
                          .attr("aria-label", labels.commentScope)
                          .children(infoIcon(h))
                      ),
                      tooltip.positioner(h.div).children(
                        tooltip.popup(h.div).children(
                          labels.commentHint,
                          tooltip.arrow(h.div)
                        )
                      )
                    )
                })
              ),
              Textarea(h, {
                props: { value: props.text, disabled: sending },
                onUpdate: ({ value }) =>
                  ReviewCommentsMessage.ChangedComment({ text: value })
              })
                .ref(CommentNote)
                .attr("id", fieldId)
            )
          ),
          Button(h, {
            props: { type: "submit", disabled: !canSend }
          }).children(labels.send)
        )
    )
  }
})

/**
 * The localized texts the caller supplies to the rounds list. The package
 * carries no translations; each round entry carries its own localized title
 * and sent line, and its decision its localized label and note lines.
 */
export const ReviewRoundsLabels = Schema.Struct({
  decided: Schema.NonEmptyString,
  author: ReviewAuthorLabels
})
export type ReviewRoundsLabels = typeof ReviewRoundsLabels.Type

export const ReviewRoundsProps = Schema.Struct({
  rounds: Schema.Array(ReviewRoundEntry),
  labels: ReviewRoundsLabels
})
export type ReviewRoundsProps = typeof ReviewRoundsProps.Type

/**
 * The rounds of a review, newest first. Each round shows its localized title,
 * the agent's sent line and summary with an agent avatar, and, when the round
 * carries a decision, the user avatar, the decided line, the outcome badge
 * and the decision note lines.
 */
export const ReviewRounds = <Msg>(
  h: Html.H<Msg>,
  props: ReviewRoundsProps
) => {
  const labels = props.labels
  return ItemGroup(h).class(CLASSES.rounds).children(
    roundEntriesInOrder(props.rounds).map((round) => {
      const decision = round.decision
      return Item(h, { variant: "outline", size: "sm" })
        .key(String(round.n))
        .children(
          ItemContent(h).class(CLASSES.roundContent).children(
            ItemTitle(h).children(round.title),
            h.div.class(CLASSES.roundRow).children(
              authorAvatar(
                h,
                ROUND_AVATAR_KEY + String(round.n) + AGENT_AVATAR_SUFFIX,
                "agent",
                labels.author
              ),
              h.div.class(CLASSES.roundBody).children(
                h.p.class(CLASSES.mutedText).children(round.sent),
                h.p.class(CLASSES.text).children(round.summary)
              )
            ),
            decision === undefined
              ? undefined
              : h.div.class(CLASSES.roundRow).children(
                  authorAvatar(
                    h,
                    ROUND_AVATAR_KEY + String(round.n) + USER_AVATAR_SUFFIX,
                    "user",
                    labels.author
                  ),
                  h.div.class(CLASSES.roundDecision).children(
                    h.p.class(CLASSES.mutedText).children(labels.decided),
                    Badge(h, COMMENT_BADGE_VARIANT).children(decision.label),
                    decision.notes.map((note, index) =>
                      h.p
                        .key(String(index))
                        .class(CLASSES.text)
                        .children(note)
                    )
                  )
                )
          )
        )
    })
  )
}

/**
 * The localized labels of the facts list.
 */
export const ReviewFactsLabels = Schema.Struct({
  issue: Schema.NonEmptyString,
  session: Schema.NonEmptyString,
  page: Schema.NonEmptyString,
  tags: Schema.NonEmptyString,
  received: Schema.NonEmptyString
})
export type ReviewFactsLabels = typeof ReviewFactsLabels.Type

/**
 * The facts shown beside a review, with their texts already localized by the
 * caller: the issue key and optional title, the session, the page, the tags
 * and the waiting text of the received time.
 */
export const ReviewFactsFields = Schema.Struct({
  issueKey: Schema.String,
  issueTitle: Schema.optional(Schema.String),
  sessionId: Schema.String,
  page: Schema.String,
  tags: Schema.Array(Schema.String),
  received: Schema.NonEmptyString
})
export type ReviewFactsFields = typeof ReviewFactsFields.Type

export const ReviewFactsProps = Schema.Struct({
  ...ReviewFactsFields.fields,
  labels: ReviewFactsLabels
})
export type ReviewFactsProps = typeof ReviewFactsProps.Type

const factRow = <Msg>(
  h: Html.H<Msg>,
  label: string,
  value: View.Input<Msg>
) =>
  h.div.class(CLASSES.fact).children(
    h.dt.class(CLASSES.factLabel).children(label),
    h.dd.class(CLASSES.factValue).children(value)
  )

/**
 * The facts list of a review: issue, session, page, the tag badges when
 * there are tags, and the received time. An empty or missing issue title is
 * left out of the issue value.
 */
export const ReviewFacts = <Msg>(
  h: Html.H<Msg>,
  props: ReviewFactsProps
) => {
  const labels = props.labels
  const issue = props.issueTitle === undefined || props.issueTitle === ""
    ? props.issueKey
    : props.issueKey + " · " + props.issueTitle
  return h.dl.class(CLASSES.facts).children(
    factRow(h, labels.issue, issue),
    factRow(h, labels.session, props.sessionId),
    factRow(h, labels.page, props.page),
    props.tags.length === 0
      ? undefined
      : factRow(
          h,
          labels.tags,
          h.span.class(CLASSES.tags).children(
            props.tags.map((tag, index) =>
              Badge(h, TAG_BADGE_VARIANT)
                .key(String(index))
                .children(tag)
            )
          )
        ),
    factRow(h, labels.received, props.received)
  )
}
