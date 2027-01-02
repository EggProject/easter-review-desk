import { MarkCard } from "@easter-review-desk/extension-mark-card/mark-card"
import { SubmitFeedback } from "@easter-review-desk/extension-submit-feedback/submit-feedback"
import type {
  SubmitFeedbackDraft,
  SubmitFeedbackProps
} from "@easter-review-desk/extension-submit-feedback/submit-feedback"
import { TargetSelect } from "@easter-review-desk/extension-target-select/target-select"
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
import { Html } from "effect/ui/html"
import { checkIcon, drawIcon, reloadIcon } from "./icons.ts"
import {
  CAPTURE_FAILED,
  PanelEvents,
  PanelMessage,
  PanelProps,
  RELOAD_FAILED
} from "./schema.ts"

export {
  PanelChoices,
  PanelDraft,
  PanelDrawingError,
  PanelEvents,
  PanelImages,
  PanelInstructions,
  PanelLabels,
  PanelMark,
  PanelProps,
  PanelStartInstructions,
  PanelTab
} from "./schema.ts"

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
