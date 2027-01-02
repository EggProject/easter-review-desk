import {
  MarkCard,
  MarkCardColor,
  MarkCardItem,
  MarkCardLabels
} from "@easter-review-desk/extension-mark-card/mark-card"
import {
  SubmitFeedback,
  SubmitFeedbackChoiceError,
  SubmitFeedbackDraft,
  SubmitFeedbackLabels,
  SubmitFeedbackProps,
  SubmitFeedbackStatus
} from "@easter-review-desk/extension-submit-feedback/submit-feedback"
import {
  TargetSelect,
  TargetSelectLabels
} from "@easter-review-desk/extension-target-select/target-select"
import { Alert, AlertDescription, AlertStatusIcon } from "@easter-review-desk/ui-alert/alert"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle
} from "@easter-review-desk/ui-empty/empty"
import {
  FieldDescription,
  FieldGroup,
  FieldLegend,
  FieldSet
} from "@easter-review-desk/ui-field/field"
import { Kbd } from "@easter-review-desk/ui-kbd/kbd"
import { ReviewDeskLogo } from "@easter-review-desk/ui-review-desk-logo/review-desk-logo"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"
import { Separator } from "@easter-review-desk/ui-separator/separator"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const CAPTURE_FAILED = "CaptureFailed" as const
const RELOAD_FAILED = "ReloadFailed" as const

/**
 * The drawing failure codes the panel translates: a failed picture capture or
 * a failed page reload.
 */
export const PanelDrawingError = Schema.Literals([CAPTURE_FAILED, RELOAD_FAILED])

export type PanelDrawingError = typeof PanelDrawingError.Type

/**
 * The instruction text around the stop-drawing key. `key` is the text inside
 * the keyboard hint; `beforeKey` and `afterKey` surround it.
 */
export const PanelInstructions = Schema.Struct({
  beforeKey: Schema.String,
  key: Schema.NonEmptyString,
  afterKey: Schema.String
})

export type PanelInstructions = typeof PanelInstructions.Type

/**
 * The instruction text shown before drawing starts: the `intro` sentence
 * followed by the text around the stop-drawing key.
 */
export const PanelStartInstructions = Schema.Struct({
  intro: Schema.NonEmptyString,
  beforeKey: Schema.String,
  key: Schema.NonEmptyString,
  afterKey: Schema.String
})

export type PanelStartInstructions = typeof PanelStartInstructions.Type

/**
 * The part of the active tab the panel draws: its identifier, whether Chrome
 * restricts marks on the page and its address when Chrome exposes it.
 */
export const PanelTab = Schema.Struct({
  id: Schema.Int,
  restricted: Schema.Boolean,
  url: Schema.optional(Schema.String)
})

export type PanelTab = typeof PanelTab.Type

/**
 * One mark the panel shows with the labels formatted for its position. The
 * parent builds the card labels and translates them again when the language
 * changes.
 */
export const PanelMark = Schema.Struct({
  item: MarkCardItem,
  labels: MarkCardLabels
})

export type PanelMark = typeof PanelMark.Type

/**
 * The state of the active tab draft the panel draws: its marks, selected
 * targets, drawing and submission flags, the reload or capture failure and
 * the last submission outcome.
 */
export const PanelDraft = Schema.Struct({
  marks: Schema.Array(PanelMark),
  sessionId: Schema.String,
  issueKey: Schema.String,
  picking: Schema.Boolean,
  changingMode: Schema.Boolean,
  needsReload: Schema.Boolean,
  drawingError: Schema.optional(PanelDrawingError),
  sending: Schema.Boolean,
  capturing: Schema.Boolean,
  status: Schema.optional(SubmitFeedbackStatus)
})

export type PanelDraft = typeof PanelDraft.Type

/**
 * The assignment choices of the connected Desk: the offered session and
 * issue identifiers in their caller order.
 */
export const PanelChoices = Schema.Struct({
  sessions: Schema.Array(Schema.String),
  issues: Schema.Array(Schema.String)
})

export type PanelChoices = typeof PanelChoices.Type

/**
 * The logo addresses the panel header passes to the shared Review Desk logo.
 */
export const PanelImages = Schema.Struct({
  logo: Schema.NonEmptyString,
  inverseLogo: Schema.NonEmptyString,
  mark: Schema.NonEmptyString
})

export type PanelImages = typeof PanelImages.Type

/**
 * Every visible text of the panel, already translated by the caller. The
 * target and submit parts are the shared label structures of their controls.
 */
export const PanelLabels = Schema.Struct({
  brand: Schema.NonEmptyString,
  draw: Schema.NonEmptyString,
  restricted: Schema.NonEmptyString,
  captureFailed: Schema.NonEmptyString,
  reloadFailed: Schema.NonEmptyString,
  reloadHint: Schema.NonEmptyString,
  reload: Schema.NonEmptyString,
  empty: Schema.NonEmptyString,
  enabled: Schema.NonEmptyString,
  instructions: PanelInstructions,
  start: PanelStartInstructions,
  assignment: Schema.NonEmptyString,
  assignmentHint: Schema.NonEmptyString,
  session: Schema.NonEmptyString,
  issue: Schema.NonEmptyString,
  target: TargetSelectLabels,
  submit: SubmitFeedbackLabels
})

export type PanelLabels = typeof PanelLabels.Type

/**
 * Everything the parent controls on the panel: the active tab, the draft of
 * that tab, the Desk choices and their translated error, whether opening the
 * settings failed, the logo images and the translated labels.
 */
export const PanelProps = Schema.Struct({
  tab: Schema.optional(PanelTab),
  draft: Schema.optional(PanelDraft),
  choices: PanelChoices,
  choicesError: Schema.optional(SubmitFeedbackChoiceError),
  settingsFailed: Schema.Boolean,
  images: PanelImages,
  labels: PanelLabels
})

export type PanelProps = typeof PanelProps.Type

/**
 * The intents the panel reports to the parent. The parent applies them to the
 * tab draft, its observers and the options page, and passes the new state
 * back as props.
 */
export const PanelEvents = UiSchema.TaggedEnum({
  RequestedTogglePicking: {},
  RequestedReload: {},
  RequestedColorChange: { id: Schema.NonEmptyString, color: MarkCardColor },
  RequestedNoteChange: { id: Schema.NonEmptyString, note: Schema.String },
  RequestedRemove: { id: Schema.NonEmptyString },
  RequestedSessionChange: { sessionId: Schema.String },
  RequestedIssueChange: { issueKey: Schema.String },
  RequestedSubmit: {},
  RequestedOpenSettings: {}
})

export type PanelEvents = typeof PanelEvents.Type

const PanelMessage = UiSchema.TaggedEnum({
  PressedDraw: {},
  PressedReload: {},
  ChangedColor: { id: Schema.NonEmptyString, color: MarkCardColor },
  ChangedNote: { id: Schema.NonEmptyString, note: Schema.String },
  RemovedMark: { id: Schema.NonEmptyString },
  SelectedSession: { sessionId: Schema.String },
  SelectedIssue: { issueKey: Schema.String },
  PressedSubmit: {},
  PressedOpenSettings: {}
})

type PanelMessage = typeof PanelMessage.Type

const CLASSES = {
  root: "review-desk-panel",
  body: "review-desk-panel-body",
  header: "review-desk-panel-header",
  title: "review-desk-panel-title",
  logo: "review-desk-panel-logo",
  url: "review-desk-panel-url",
  controls: "review-desk-panel-controls",
  draw: "review-desk-panel-draw",
  restricted: "review-desk-panel-restricted",
  warningDescription: "review-desk-panel-warning-description",
  reload: "review-desk-panel-reload",
  scroll: "review-desk-panel-scroll",
  content: "review-desk-panel-content",
  empty: "review-desk-panel-empty",
  assignmentFields: "review-desk-panel-assignment-fields"
} as const

const LIVE_PANEL_SLOT = "live-panel"
const HEADER_SLOT = "panel-header"
const ASSIGNMENT_SLOT = "assignment"
const DRAWING_HELP_ID = "drawing-help"
const SESSION_SELECT_ID = "session-select"
const ISSUE_SELECT_ID = "issue-select"
const LOGO_VARIANT = "mark"
const SCROLL_KEY_PREFIX = "live-panel:"
const NO_TAB_SCROLL_KEY = "live-panel:no-tab"
const SESSION_KEY = "session"
const ISSUE_KEY = "issue"
const INLINE_START = "inline-start"

const ICON_ATTRIBUTES = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "1.75",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true"
} as const

const CHECK_PATH = "M20 6 9 17l-5-5"

const DRAW_PATHS = [
  "M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033z",
  "M5 3a2 2 0 0 0-2 2",
  "M19 3a2 2 0 0 1 2 2",
  "M5 21a2 2 0 0 1-2-2",
  "M9 3h1",
  "M9 21h2",
  "M14 3h1",
  "M3 9v1",
  "M21 9v2",
  "M3 14v1"
] as const

const RELOAD_PATHS = [
  "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8",
  "M21 3v5h-5"
] as const

const icon = <Message>(h: Html.Tags<Message>) => h.svg.attrs(ICON_ATTRIBUTES)

const checkIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", INLINE_START)
    .children(h.path.attr("d", CHECK_PATH))

const drawIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", INLINE_START)
    .children(DRAW_PATHS.map((path) => h.path.attr("d", path)))

const reloadIcon = <Message>(h: Html.Tags<Message>) =>
  icon(h)
    .attr("data-icon", INLINE_START)
    .children(RELOAD_PATHS.map((path) => h.path.attr("d", path)))

/**
 * The side panel view of the Chrome extension. It shows the active tab, the
 * drawing toggle, the reload and capture warnings, the empty state, the mark
 * cards, the assignment selects and the submission feedback from the shared
 * extension packages. Every state and label comes from the parent; the panel
 * starts no browser or network call and asks for or stores no key.
 */
export const Panel = Html.component({
  name: "Panel",
  props: PanelProps,
  model: Schema.Null,
  message: PanelMessage,
  events: PanelEvents
}).make({
  init: () => null,
  update: {
    PressedDraw: ($) => $.emit(PanelEvents.RequestedTogglePicking()),
    PressedReload: ($) => $.emit(PanelEvents.RequestedReload()),
    ChangedColor: ($, { id, color }) =>
      $.emit(PanelEvents.RequestedColorChange({ id, color })),
    ChangedNote: ($, { id, note }) =>
      $.emit(PanelEvents.RequestedNoteChange({ id, note })),
    RemovedMark: ($, { id }) => $.emit(PanelEvents.RequestedRemove({ id })),
    SelectedSession: ($, { sessionId }) =>
      $.emit(PanelEvents.RequestedSessionChange({ sessionId })),
    SelectedIssue: ($, { issueKey }) =>
      $.emit(PanelEvents.RequestedIssueChange({ issueKey })),
    PressedSubmit: ($) => $.emit(PanelEvents.RequestedSubmit()),
    PressedOpenSettings: ($) => $.emit(PanelEvents.RequestedOpenSettings())
  },
  view: (h) => {
    const { choices, images, labels, settingsFailed, tab } = h.props
    const draft = h.props.draft
    const picking = draft?.picking ?? false
    const sending = draft?.sending ?? false
    const changingMode = draft?.changingMode ?? false
    const drawDisabled =
      tab === undefined || tab.restricted || changingMode || sending
    const drawHelp =
      tab?.restricted === true || draft?.needsReload === true
        ? DRAWING_HELP_ID
        : undefined
    const showEmpty =
      draft !== undefined &&
      draft.marks.length === 0 &&
      tab?.restricted !== true
    const warningMessage =
      draft?.drawingError === CAPTURE_FAILED
        ? labels.captureFailed
        : draft?.drawingError === RELOAD_FAILED
          ? labels.reloadFailed
          : labels.reloadHint
    const warning =
      draft !== undefined &&
      (draft.needsReload || draft.drawingError !== undefined)
        ? Alert(h, "warning").children(
            AlertStatusIcon(h, "error"),
            AlertDescription(h)
              .class(CLASSES.warningDescription)
              .attr("id", DRAWING_HELP_ID)
              .children(
                warningMessage,
                draft.needsReload
                  ? Button(h, {
                      variant: "outline",
                      onPress: PanelMessage.PressedReload()
                    })
                      .attr("data-slot", "button")
                      .class(CLASSES.reload)
                      .children(reloadIcon(h), labels.reload)
                  : undefined
              )
          )
        : undefined
    const feedbackDraft: SubmitFeedbackDraft | undefined =
      draft === undefined
        ? undefined
        : {
            markCount: draft.marks.length,
            sending: draft.sending,
            capturing: draft.capturing,
            ...(draft.status === undefined ? {} : { status: draft.status })
          }
    const feedbackProps: SubmitFeedbackProps = {
      settingsFailed,
      labels: labels.submit,
      ...(feedbackDraft === undefined ? {} : { draft: feedbackDraft }),
      ...(h.props.choicesError === undefined
        ? {}
        : { choicesError: h.props.choicesError })
    }
    return h.main
      .class(CLASSES.root)
      .attr("data-slot", LIVE_PANEL_SLOT)
      .attr(
        "data-tab-id",
        tab === undefined ? undefined : String(tab.id)
      )
      .children(
        h.div.class(CLASSES.body).children(
          h.header
            .class(CLASSES.header)
            .attr("data-slot", HEADER_SLOT)
            .children(
              h.h1.class(CLASSES.title).children(
                labels.brand,
                ReviewDeskLogo(h, { images, variant: LOGO_VARIANT }).class(
                  CLASSES.logo
                )
              ),
              tab === undefined || tab.url === undefined
                ? undefined
                : h.p
                    .class(CLASSES.url)
                    .attr("title", tab.url)
                    .children(tab.url)
            ),
          h.div.class(CLASSES.controls).children(
            Button(h, {
              variant: "default",
              props: { disabled: drawDisabled },
              onPress: PanelMessage.PressedDraw()
            })
              .attr("data-slot", "button")
              .attr("aria-pressed", picking ? "true" : "false")
              .attr("aria-describedby", drawHelp)
              .class(CLASSES.draw)
              .children(
                picking ? checkIcon(h) : drawIcon(h),
                labels.draw
              ),
            tab?.restricted === true
              ? h.p
                  .class(CLASSES.restricted)
                  .attr("id", DRAWING_HELP_ID)
                  .children(labels.restricted)
              : undefined,
            warning
          ),
          ScrollArea(h, {
            key:
              tab === undefined
                ? NO_TAB_SCROLL_KEY
                : SCROLL_KEY_PREFIX + String(tab.id),
            class: CLASSES.scroll,
            children: [h.div.class(CLASSES.content).children(
              showEmpty
                ? Empty(h).class(CLASSES.empty).children(
                    EmptyHeader(h).children(
                      EmptyTitle(h).children(
                        picking ? labels.enabled : labels.empty
                      ),
                      EmptyDescription(h).children(
                        !picking
                          ? [
                              labels.start.intro,
                              labels.start.beforeKey,
                              Kbd(h).children(labels.start.key),
                              labels.start.afterKey
                            ]
                          : [
                              labels.instructions.beforeKey,
                              Kbd(h).children(labels.instructions.key),
                              labels.instructions.afterKey
                            ]
                      )
                    )
                  )
                : undefined,
              draft?.marks.map((mark) =>
                MarkCard(h, {
                  key: mark.item.mark.id,
                  props: {
                    item: mark.item,
                    sending,
                    labels: mark.labels
                  },
                  onEmit: {
                    RequestedColorChange: ({ id, color }) =>
                      PanelMessage.ChangedColor({ id, color }),
                    RequestedNoteChange: ({ id, note }) =>
                      PanelMessage.ChangedNote({ id, note }),
                    RequestedRemove: ({ id }) =>
                      PanelMessage.RemovedMark({ id })
                  }
                })
              ),
              Separator(h),
              h.section.attr("data-slot", ASSIGNMENT_SLOT).children(
                FieldSet(h).children(
                  FieldLegend(h).children(labels.assignment),
                  FieldDescription(h).children(labels.assignmentHint),
                  FieldGroup(h)
                    .class(CLASSES.assignmentFields)
                    .children(
                      TargetSelect(h, {
                        key: SESSION_KEY,
                        props: {
                          id: SESSION_SELECT_ID,
                          label: labels.session,
                          choices: choices.sessions,
                          value: draft?.sessionId ?? "",
                          labels: labels.target,
                          disabled: tab === undefined || sending
                        },
                        onEmit: {
                          Selected: ({ value }) =>
                            PanelMessage.SelectedSession({
                              sessionId: value
                            })
                        }
                      }),
                      TargetSelect(h, {
                        key: ISSUE_KEY,
                        props: {
                          id: ISSUE_SELECT_ID,
                          label: labels.issue,
                          choices: choices.issues,
                          value: draft?.issueKey ?? "",
                          labels: labels.target,
                          disabled: tab === undefined || sending
                        },
                        onEmit: {
                          Selected: ({ value }) =>
                            PanelMessage.SelectedIssue({ issueKey: value })
                        }
                      })
                    )
                )
              )
            )]
          })
        ),
        SubmitFeedback(h, {
          props: feedbackProps,
          onEmit: {
            RequestedSubmit: () => PanelMessage.PressedSubmit(),
            RequestedOpenSettings: () => PanelMessage.PressedOpenSettings()
          }
        })
      )
  }
})
