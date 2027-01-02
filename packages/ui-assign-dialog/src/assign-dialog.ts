import { Effect, Schema, Stream } from "effect"
import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Dialog } from "effect/ui/kit"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  Field,
  FieldGroup,
  FieldLabel
} from "@easter-review-desk/ui-field/field"
import { Select } from "@easter-review-desk/ui-select/select"
import { Toast, Toaster } from "@easter-review-desk/ui-toast/toast"

const ASSIGN_DIALOG_ID = "review-desk-assign-dialog"
const SESSION_FIELD_ID = "assign-dialog-session"
const ISSUE_FIELD_ID = "assign-dialog-issue"
// Match the existing client’s default Sonner lifetime.
const NOTICE_LIFETIME = 4000
const NOTICE_KEY_PREFIX = "assign-dialog-notice-"

/**
 * The popup id of the assign dialog. The screen marks the element that takes
 * focus after a successful assignment with this id as `data-final-focus`.
 */
export const AssignDialogPopupId = ASSIGN_DIALOG_ID

const CLASSES = {
  root: "review-desk-assign-dialog",
  dialog: "review-desk-assign-dialog-dialog",
  portal: "review-desk-assign-dialog-portal",
  overlay: "review-desk-assign-dialog-overlay",
  viewport: "review-desk-assign-dialog-viewport",
  content: "review-desk-assign-dialog-content",
  header: "review-desk-assign-dialog-header",
  title: "review-desk-assign-dialog-title",
  description: "review-desk-assign-dialog-description",
  fields: "review-desk-assign-dialog-fields",
  field: "review-desk-assign-dialog-field",
  trigger: "review-desk-assign-dialog-trigger",
  footer: "review-desk-assign-dialog-footer"
} as const

const NO_TARGET_CHOICE = "none"
const TARGET_CHOICE_PREFIX = "id:"

/**
 * The target of an assignment: a session, an issue or both. An omitted field
 * stays absent so the parent receives exactly the chosen identifiers.
 */
export const AssignmentTarget = Schema.Struct({
  sessionId: Schema.optional(Schema.NonEmptyString),
  issueKey: Schema.optional(Schema.NonEmptyString)
})

export type AssignmentTarget = typeof AssignmentTarget.Type

/**
 * The result of one assignment request. `Assigned` carries the stored
 * targets, `Missing` reports a submission the server does not know and
 * `Failed` any other failure.
 */
export const AssignmentOutcome = UiSchema.TaggedEnum({
  Assigned: {
    sessionId: Schema.optional(Schema.String),
    issueKey: Schema.optional(Schema.String)
  },
  Missing: {},
  Failed: {}
})

export type AssignmentOutcome = typeof AssignmentOutcome.Type

/**
 * The parent's answer to one assignment request. `attempt` changes for each
 * completed request, so an identical failure still produces a new notice.
 */
export const AssignmentResult = Schema.Struct({
  submissionId: Schema.String,
  attempt: Schema.Int,
  outcome: AssignmentOutcome
})

export type AssignmentResult = typeof AssignmentResult.Type

/**
 * The localized labels of the notification region and the two notification
 * types the dialog shows.
 */
export const AssignDialogToastLabels = Schema.Struct({
  region: Schema.NonEmptyString,
  info: Schema.NonEmptyString,
  error: Schema.NonEmptyString,
  close: Schema.NonEmptyString
})

export type AssignDialogToastLabels = typeof AssignDialogToastLabels.Type

/**
 * The localized texts of the assign dialog. The description is supplied
 * separately because it includes the submission's page title.
 */
export const AssignDialogLabels = Schema.Struct({
  title: Schema.NonEmptyString,
  session: Schema.NonEmptyString,
  issue: Schema.NonEmptyString,
  unset: Schema.NonEmptyString,
  cancel: Schema.NonEmptyString,
  assign: Schema.NonEmptyString,
  assigned: Schema.NonEmptyString,
  missing: Schema.NonEmptyString,
  failed: Schema.NonEmptyString,
  toast: AssignDialogToastLabels
})

export type AssignDialogLabels = typeof AssignDialogLabels.Type

/**
 * Optional positioning and alignment settings of the two shared selects,
 * taken from the caller's configuration.
 */
export const AssignDialogSelect = Schema.Struct({
  sideOffset: Schema.optional(Schema.Number),
  alignOffset: Schema.optional(Schema.Number),
  alignItemWithTrigger: Schema.optional(Schema.Boolean)
})

export type AssignDialogSelect = typeof AssignDialogSelect.Type

/**
 * Everything the caller controls on the assign dialog: whether it is open,
 * the submission and its formatted description, the offered session and
 * issue choices, every label, the optional select settings and the latest
 * assignment result.
 */
export const AssignDialogProps = Schema.Struct({
  open: Schema.Boolean,
  submission: Schema.optional(Submission),
  description: Schema.optional(Schema.NonEmptyString),
  sessions: Schema.Array(Schema.String),
  issues: Schema.Array(Schema.String),
  labels: AssignDialogLabels,
  select: Schema.optional(AssignDialogSelect),
  notificationsKeyCode: Schema.optional(Schema.NonEmptyString),
  result: Schema.optional(AssignmentResult)
})

export type AssignDialogProps = typeof AssignDialogProps.Type

/**
 * What the assign dialog reports to its parent: an assignment request with
 * the submission id and exactly the chosen target, or that the dialog closed
 * after a cancel or a successful assignment.
 */
export const AssignDialogEvents = UiSchema.TaggedEnum({
  RequestedAssign: {
    submissionId: Schema.String,
    assignment: AssignmentTarget
  },
  Closed: { assigned: Schema.Boolean }
})

export type AssignDialogEvents = typeof AssignDialogEvents.Type

const AssignmentNoticeKind = Schema.Literals([
  "assigned",
  "missing",
  "failed"
])

type AssignmentNoticeKind = typeof AssignmentNoticeKind.Type

const AssignmentNotice = Schema.Struct({
  id: Schema.Int,
  kind: AssignmentNoticeKind,
  description: Schema.optional(Schema.NonEmptyString)
})

type AssignmentNotice = typeof AssignmentNotice.Type

const OpenSelect = Schema.Literals(["session", "issue"])

const AssignDialogModel = Schema.Struct({
  session: Schema.NullOr(Schema.String),
  issue: Schema.NullOr(Schema.String),
  openSelect: Schema.NullOr(OpenSelect),
  pending: Schema.Boolean,
  notifications: Schema.Array(AssignmentNotice),
  nextNotificationId: Schema.Int
})

const AssignDialogMessage = UiSchema.TaggedEnum({
  SyncedProps: {
    reset: Schema.Boolean,
    result: Schema.optional(AssignmentResult)
  },
  RequestedOpenSessionSelect: {},
  RequestedCloseSessionSelect: {},
  PickedSessionChoice: { value: Schema.String },
  RequestedOpenIssueSelect: {},
  RequestedCloseIssueSelect: {},
  PickedIssueChoice: { value: Schema.String },
  PressedCancel: {},
  PressedAssign: {},
  RequestedCloseDialog: {},
  DismissedNotification: { id: Schema.Int },
  DismissedNotifications: {}
})

type AssignDialogMessage = typeof AssignDialogMessage.Type

const choiceOfTarget = (target: string | null): string =>
  target === null ? NO_TARGET_CHOICE : TARGET_CHOICE_PREFIX + target

const assignmentOf = (
  session: string | null,
  issue: string | null
): AssignmentTarget => ({
  ...(session === null ? {} : { sessionId: session }),
  ...(issue === null ? {} : { issueKey: issue })
})

const assignmentDescription = (
  sessionId: string | undefined,
  issueKey: string | undefined
): string => {
  const parts: Array<string> = []
  if (sessionId !== undefined) parts.push(sessionId)
  if (issueKey !== undefined) parts.push(issueKey)
  return parts.join(", ")
}

const noticeOf = (
  id: number,
  kind: AssignmentNoticeKind,
  description?: string
): AssignmentNotice => ({
  id,
  kind,
  ...(description === undefined || description === ""
    ? {}
    : { description })
})

const syncedMessage = (
  props: AssignDialogProps,
  previous: AssignDialogProps
): AssignDialogMessage | undefined => {
  const reset =
    (!previous.open && props.open) ||
    props.submission?.id !== previous.submission?.id
  const resultChanged =
    props.result !== undefined &&
    (props.result.attempt !== previous.result?.attempt || props.result.submissionId !== previous.result.submissionId)
  if (!reset && !resultChanged) return undefined
  if (props.result !== undefined && resultChanged) {
    return AssignDialogMessage.SyncedProps({
      reset,
      result: props.result
    })
  }
  return AssignDialogMessage.SyncedProps({ reset })
}

/**
 * The dialog that assigns one submission to a session, an issue or both.
 * The component owns the chosen targets, the open select, the pending lock
 * and the notifications. It emits `RequestedAssign` with the exact chosen
 * target and emits `Closed` on cancel or after a successful assignment. The
 * parent performs the request and answers with `result`; a failed result
 * keeps the dialog open with the chosen targets and shows an error notice.
 */
export const AssignDialog = Html.component({
  name: "AssignDialog",
  props: AssignDialogProps,
  model: AssignDialogModel,
  message: AssignDialogMessage,
  events: AssignDialogEvents,
  restore: false
}).make({
  init: () => ({
    session: null,
    issue: null,
    openSelect: null,
    pending: false,
    notifications: [],
    nextNotificationId: 1
  }),
  onPropsChange: syncedMessage,
  update: {
    SyncedProps: ($, { reset, result }) => {
      const base = reset
        ? {
            ...$.model,
            session: null,
            issue: null,
            openSelect: null,
            pending: false
          }
        : $.model
      // Only the pending submission may unlock its controls or return focus.
      const current = $.props.open && $.props.submission?.id === result?.submissionId && base.pending
      if (result === undefined || ($.props.open && !current)) {
        return reset ? $.set(base) : $.model
      }
      const noticeId = base.nextNotificationId
      if (result.outcome._tag === "Assigned") {
        const description = assignmentDescription(
          result.outcome.sessionId,
          result.outcome.issueKey
        )
        const notice = noticeOf(noticeId, "assigned", description)
        const assigned = $.set({
          ...base,
          pending: false,
          notifications: [...base.notifications, notice],
          nextNotificationId: noticeId + 1
        })
        return current ? assigned.emit(AssignDialogEvents.Closed({ assigned: true })) : assigned
      }
      const kind: AssignmentNoticeKind =
        result.outcome._tag === "Missing" ? "missing" : "failed"
      const notice = noticeOf(noticeId, kind)
      return $.set({
        ...base,
        pending: false,
        notifications: [...base.notifications, notice],
        nextNotificationId: noticeId + 1
      })
    },
    RequestedOpenSessionSelect: ($) =>
      $.model.pending
        ? $.model
        : $.evolve({ openSelect: "session" }),
    RequestedCloseSessionSelect: ($) =>
      $.model.openSelect === "session"
        ? $.evolve({ openSelect: null })
        : $.model,
    PickedSessionChoice: ($, { value }) => {
      if ($.model.pending) return $.model
      if (value === NO_TARGET_CHOICE) return $.evolve({ session: null })
      if (!value.startsWith(TARGET_CHOICE_PREFIX)) return $.model
      return $.evolve({
        session: value.slice(TARGET_CHOICE_PREFIX.length)
      })
    },
    RequestedOpenIssueSelect: ($) =>
      $.model.pending ? $.model : $.evolve({ openSelect: "issue" }),
    RequestedCloseIssueSelect: ($) =>
      $.model.openSelect === "issue"
        ? $.evolve({ openSelect: null })
        : $.model,
    PickedIssueChoice: ($, { value }) => {
      if ($.model.pending) return $.model
      if (value === NO_TARGET_CHOICE) return $.evolve({ issue: null })
      if (!value.startsWith(TARGET_CHOICE_PREFIX)) return $.model
      return $.evolve({
        issue: value.slice(TARGET_CHOICE_PREFIX.length)
      })
    },
    PressedCancel: ($) =>
      $.model.pending
        ? $.model
        : $.emit(AssignDialogEvents.Closed({ assigned: false })),
    RequestedCloseDialog: ($) =>
      $.model.pending
        ? $.model
        : $.emit(AssignDialogEvents.Closed({ assigned: false })),
    PressedAssign: ($) => {
      if ($.model.pending) return $.model
      const submission = $.props.submission
      if (submission === undefined) return $.model
      if ($.model.session === null && $.model.issue === null) {
        return $.model
      }
      return $.evolve({ pending: true, openSelect: null }).emit(
        AssignDialogEvents.RequestedAssign({
          submissionId: submission.id,
          assignment: assignmentOf($.model.session, $.model.issue)
        })
      )
    },
    DismissedNotifications: $ => $.evolve({ notifications: [] }),
    DismissedNotification: ($, { id }) =>
      $.evolve({
        notifications: $.model.notifications.filter(
          (notice) => notice.id !== id
        )
      })
  },
  subscriptions: ({ model }) => model.notifications.map(notice =>
    Subscription.make(NOTICE_KEY_PREFIX + String(notice.id), [notice.id], ([id]) =>
      Stream.fromEffect(Effect.delay(Effect.succeed(AssignDialogMessage.DismissedNotification({ id })), NOTICE_LIFETIME)))
  ),
  view: (h, model) => {
    const labels = h.props.labels
    const submission = h.props.submission
    const description = h.props.description ?? ""
    const pending = model.pending
    const hasTarget = model.session !== null || model.issue !== null
    const selectSettings = h.props.select
    const selectPopupProps =
      selectSettings === undefined
        ? {}
        : {
            ...(selectSettings.sideOffset === undefined
              ? {}
              : { sideOffset: selectSettings.sideOffset }),
            ...(selectSettings.alignOffset === undefined
              ? {}
              : { alignOffset: selectSettings.alignOffset }),
            ...(selectSettings.alignItemWithTrigger === undefined
              ? {}
              : {
                  alignItemWithTrigger: selectSettings.alignItemWithTrigger
                })
          }

    const selectField = (
      kind: "session" | "issue",
      id: string,
      label: string,
      choices: ReadonlyArray<string>,
      value: string | null
    ) => {
      const items = [
        { value: NO_TARGET_CHOICE, label: labels.unset },
        ...choices.map((choice) => ({
          value: choiceOfTarget(choice),
          label: choice
        }))
      ]
      return Select(h, {
        key: kind,
        props: {
          id,
          open: model.openSelect === kind,
          items,
          value: choiceOfTarget(value),
          disabled: pending,
          ...selectPopupProps
        },
        onEmit: {
          RequestedOpen: () =>
            kind === "session"
              ? AssignDialogMessage.RequestedOpenSessionSelect()
              : AssignDialogMessage.RequestedOpenIssueSelect(),
          RequestedClose: () =>
            kind === "session"
              ? AssignDialogMessage.RequestedCloseSessionSelect()
              : AssignDialogMessage.RequestedCloseIssueSelect(),
          Picked: ({ value: picked }) =>
            typeof picked === "string"
              ? kind === "session"
                ? AssignDialogMessage.PickedSessionChoice({
                    value: picked
                  })
                : AssignDialogMessage.PickedIssueChoice({
                    value: picked
                  })
              : undefined,
          Settled: () => undefined
        },
        view: (select) =>
          Field(h, { disabled: pending })
            .class(CLASSES.field)
            .children(
              FieldLabel(h, { htmlFor: id }).children(label),
              select
                .trigger({
                  element: h.button.class(CLASSES.trigger),
                  size: "default"
                })
                .children(select.value(h.span)),
              select.portal(h.div).children(
                select.content(h.div).children(
                  select.scrollUpButton({ element: h.div }),
                  select.list(h.div).children(
                    select
                      .group({ element: h.div, group: kind })
                      .children(
                        select
                          .groupLabel({ element: h.div, group: kind })
                          .attr("hidden", ""),
                        items.map((item) =>
                          select
                            .item({ element: h.div, value: item.value })
                            .children(
                              select
                                .itemText(h.div)
                                .children(item.label),
                              select.itemIndicator({
                                element: h.span,
                                value: item.value
                              })
                            )
                        )
                      )
                  ),
                  select.scrollDownButton({ element: h.div })
                )
              )
            )
      })
    }

    const toastItems = model.notifications.map((notice) => {
      const assigned = notice.kind === "assigned"
      const toastType: "info" | "error" = assigned ? "info" : "error"
      const title = assigned
        ? labels.assigned
        : notice.kind === "missing"
          ? labels.missing
          : labels.failed
      return Toast(h, {
        key: NOTICE_KEY_PREFIX + String(notice.id),
        props: {
          type: toastType,
          typeLabel: assigned ? labels.toast.info : labels.toast.error,
          title,
          ...(notice.description === undefined
            ? {}
            : { description: notice.description }),
          closeLabel: labels.toast.close
        },
        onEmit: {
          Dismissed: () =>
            AssignDialogMessage.DismissedNotification({
              id: notice.id
            }),
          ActionPressed: () => undefined
        }
      })
    })

    const notifications = () => Toaster(h, {
      props: {
        label: labels.toast.region,
        ...(h.props.notificationsKeyCode === undefined ? {} : { notificationsKeyCode: h.props.notificationsKeyCode })
      },
      onDismiss: AssignDialogMessage.DismissedNotifications(),
      children: toastItems
    })
    const inDialog = submission !== undefined && h.props.open
    const dialogView =
      submission === undefined
        ? undefined
        : Dialog(h, {
            props: {
              open: h.props.open,
              id: AssignDialogPopupId
            },
            onEmit: {
              RequestedOpen: () => undefined,
              RequestedClose: () =>
                AssignDialogMessage.RequestedCloseDialog(),
              Settled: () => undefined
            },
            view: (dialog) =>
              h.div.class(CLASSES.dialog).children(
                dialog
                  .portal(
                    h.div
                      .class(CLASSES.portal)
                      .attr("data-slot", "dialog-portal")
                  )
                  ?.children(
                    dialog.backdrop(
                      h.div
                        .class(CLASSES.overlay)
                        .attr("data-slot", "dialog-overlay")
                    ),
                    dialog
                      .viewport(h.div.class(CLASSES.viewport))
                      .children(
                        dialog
                          .popup(h.div)
                          .class(CLASSES.content)
                          .attr("data-slot", "dialog-content")
                          .children(
                            h.div
                              .class(CLASSES.header)
                              .attr("data-slot", "dialog-header")
                              .children(
                                dialog
                                  .title(h.h2)
                                  .class(CLASSES.title)
                                  .attr("data-slot", "dialog-title")
                                  .children(labels.title),
                                dialog
                                  .description(h.p)
                                  .class(CLASSES.description)
                                  .attr(
                                    "data-slot",
                                    "dialog-description"
                                  )
                                  .children(description)
                              ),
                            FieldGroup(h)
                              .class(CLASSES.fields)
                              .children(
                                selectField(
                                  "session",
                                  SESSION_FIELD_ID,
                                  labels.session,
                                  h.props.sessions,
                                  model.session
                                ),
                                selectField(
                                  "issue",
                                  ISSUE_FIELD_ID,
                                  labels.issue,
                                  h.props.issues,
                                  model.issue
                                )
                              ),
                            h.div
                              .class(CLASSES.footer)
                              .attr("data-slot", "dialog-footer")
                              .children(
                                Button(h, {
                                  variant: "outline",
                                  props: { disabled: pending },
                                  onPress:
                                    AssignDialogMessage.PressedCancel()
                                })
                                  .attr("data-slot", "button")
                                  .children(labels.cancel),
                                Button(h, {
                                  props: {
                                    disabled: pending || !hasTarget
                                  },
                                  onPress:
                                    AssignDialogMessage.PressedAssign()
                                })
                                  .attr("data-slot", "button")
                                  .children(labels.assign)
                              ),
                            inDialog ? notifications() : undefined
                          )
                      )
                  )
              )
          })

    return h.div.class(CLASSES.root).children(
      dialogView,
      inDialog ? undefined : notifications()
    )
  }
})
