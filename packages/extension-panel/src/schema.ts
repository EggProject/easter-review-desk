import {
  MarkCardColor,
  MarkCardItem,
  MarkCardLabels
} from "@easter-review-desk/extension-mark-card/mark-card"
import {
  SubmitFeedbackChoiceError,
  SubmitFeedbackLabels,
  SubmitFeedbackStatus
} from "@easter-review-desk/extension-submit-feedback/submit-feedback"
import {
  TargetSelectLabels
} from "@easter-review-desk/extension-target-select/target-select"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"

export const CAPTURE_FAILED = "CaptureFailed" as const
export const RELOAD_FAILED = "ReloadFailed" as const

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

export const PanelMessage = UiSchema.TaggedEnum({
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

export type PanelMessage = typeof PanelMessage.Type
