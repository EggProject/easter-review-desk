import { Schema } from "effect"
import { Command as EffectCommand, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { submissionGroups } from "@easter-review-desk/review-state/lib/submission-view"
import {
  Empty,
  EmptyHeader,
  EmptyTitle
} from "@easter-review-desk/ui-empty/empty"
import {
  AssignDialog,
  AssignDialogLabels,
  AssignDialogPopupId,
  AssignDialogSelect,
  AssignmentResult,
  AssignmentTarget
} from "@easter-review-desk/ui-assign-dialog/assign-dialog"
import {
  SubmissionCard,
  SubmissionCardLabels
} from "@easter-review-desk/ui-submission-card/submission-card"

const CLASSES = {
  root: "review-desk-submissions",
  inactive: "review-desk-submissions-inactive",
  title: "review-desk-submissions-title",
  group: "review-desk-submissions-group",
  heading: "review-desk-submissions-heading",
  assignedHeading: "review-desk-submissions-assigned-heading",
  cards: "review-desk-submissions-cards"
} as const

const ASSIGNED_HEADING_REFERENCE = "SubmissionsAssignedHeading"

const SubmissionsAssignedHeading = Html.ref(
  ASSIGNED_HEADING_REFERENCE,
  "h2"
)

const focusAssignedHeading = () =>
  HtmlCommand.Focus.make({ ref: SubmissionsAssignedHeading }).pipe(
    EffectCommand.asNoop
  )

/**
 * The localized texts of the submissions screen: its title, the two group
 * names, the empty group text and the labels of the assign dialog (whose
 * assign label is also the card button text).
 */
export const SubmissionsScreenLabels = Schema.Struct({
  title: Schema.NonEmptyString,
  unassigned: Schema.NonEmptyString,
  assigned: Schema.NonEmptyString,
  empty: Schema.NonEmptyString,
  dialog: AssignDialogLabels
})

export type SubmissionsScreenLabels = typeof SubmissionsScreenLabels.Type

/**
 * The intent of the submissions screen: assign a submission to exactly the
 * chosen target. The parent performs the request and passes back the result.
 */
export const SubmissionsScreenEvents = UiSchema.TaggedEnum({
  RequestedAssign: {
    attempt: Schema.Int,
    submissionId: Schema.String,
    assignment: AssignmentTarget
  }
})

export type SubmissionsScreenEvents = typeof SubmissionsScreenEvents.Type

const assignmentSubject = {
  submission: Submission,
  description: Schema.NonEmptyString
}

const SubmissionCardEntry = Schema.Struct({
  ...assignmentSubject,
  labels: SubmissionCardLabels
})

type SubmissionCardEntry = typeof SubmissionCardEntry.Type

const SubmissionsScreenGroup = Schema.Struct({
  assigned: Schema.Boolean,
  title: Schema.NonEmptyString,
  count: Schema.NonEmptyString,
  items: Schema.Array(SubmissionCardEntry)
})

type SubmissionsScreenGroup = typeof SubmissionsScreenGroup.Type

const SubmissionsScreenShellProps = Schema.Struct({
  active: Schema.Boolean,
  notificationsKeyCode: Schema.optional(Schema.NonEmptyString),
  groups: Schema.Array(SubmissionsScreenGroup),
  sessions: Schema.Array(Schema.String),
  issues: Schema.Array(Schema.String),
  labels: SubmissionsScreenLabels,
  select: Schema.optional(AssignDialogSelect),
  result: Schema.optional(AssignmentResult)
})

type SubmissionsScreenShellProps = typeof SubmissionsScreenShellProps.Type

const SubmissionsScreenModel = Schema.Struct({
  selected: Schema.NullOr(Schema.Struct(assignmentSubject)),
  restoreAssignedHeading: Schema.Boolean
})

const SubmissionsScreenMessage = UiSchema.TaggedEnum({
  LeftScreen: {},
  RequestedOpenAssignDialog: assignmentSubject,
  RequestedAssign: {
    attempt: Schema.Int,
    submissionId: Schema.String,
    assignment: AssignmentTarget
  },
  ClosedAssignDialog: { assigned: Schema.Boolean }
})

const SubmissionsScreenShell = Html.component({
  name: "SubmissionsScreen",
  props: SubmissionsScreenShellProps,
  model: SubmissionsScreenModel,
  message: SubmissionsScreenMessage,
  events: SubmissionsScreenEvents,
  restore: false
}).make({
  init: () => ({
    selected: null,
    restoreAssignedHeading: false
  }),
  onPropsChange: (props, previous) => previous.active && !props.active
    ? SubmissionsScreenMessage.LeftScreen()
    : undefined,
  update: {
    LeftScreen: $ => $.evolve({ selected: null, restoreAssignedHeading: false }),
    RequestedOpenAssignDialog: ($, { submission, description }) =>
      $.evolve({
        selected: { submission, description },
        restoreAssignedHeading: false
      }),
    RequestedAssign: ($, { attempt, submissionId, assignment }) =>
      $.emit(
        SubmissionsScreenEvents.RequestedAssign({
          attempt,
          submissionId,
          assignment
        })
      ),
    ClosedAssignDialog: ($, { assigned }) => {
      const next = {
        selected: null,
        restoreAssignedHeading: assigned
      }
      return assigned
        ? $.set(next).run(focusAssignedHeading())
        : $.set(next)
    }
  },
  view: (h, model) => {
    const props = h.props
    const labels = props.labels
    const selected = props.active ? model.selected : null
    const current = selected === null
      ? undefined
      : props.groups
          .flatMap((group) => group.items)
          .find((item) => item.submission.id === selected.submission.id)
    return h.section
      .class(props.active ? CLASSES.root : CLASSES.inactive)
      .attr("aria-label", props.active ? labels.title : undefined)
      .children(
        props.active ? h.h1.class(CLASSES.title).children(labels.title) : undefined,
        props.groups.map((group) => {
          const heading = group.assigned
            ? h.h2
                .class(CLASSES.heading)
                .class(CLASSES.assignedHeading)
                .ref(SubmissionsAssignedHeading)
                .attr("tabindex", String(-1))
                .attr(
                  "data-final-focus",
                  model.restoreAssignedHeading
                    ? AssignDialogPopupId
                    : undefined
                )
                .children(group.title, h.span.children(" ("), group.count, h.span.children(")"))
            : h.h2
                .class(CLASSES.heading)
                .children(group.title, h.span.children(" ("), group.count, h.span.children(")"))
          return h.section
            .key(String(group.assigned))
            .class(CLASSES.group)
            .attr("aria-label", group.title)
            .children(
              heading,
              group.items.length === 0
                ? Empty(h).children(
                    EmptyHeader(h).children(
                      EmptyTitle(h).children(labels.empty)
                    )
                  )
                : h.div
                    .class(CLASSES.cards)
                    .children(
                      group.items.map((item) =>
                        SubmissionCard(h, {
                          key: item.submission.id,
                          props: {
                            submission: item.submission,
                            labels: item.labels
                          },
                          onEmit: {
                            RequestedAssign: () =>
                              SubmissionsScreenMessage.RequestedOpenAssignDialog({
                                submission: item.submission,
                                description: item.description
                              })
                          }
                        })
                      )
                    )
            )
        }),
        AssignDialog(h, {
          props: {
            open: selected !== null,
            ...(selected === null
              ? {}
              : {
                  submission: selected.submission,
                  description: current?.description ?? selected.description
                }),
            sessions: props.sessions,
            issues: props.issues,
            labels: props.labels.dialog,
            ...(props.notificationsKeyCode === undefined ? {} : { notificationsKeyCode: props.notificationsKeyCode }),
            ...(props.select === undefined
              ? {}
              : { select: props.select }),
            ...(props.result === undefined
              ? {}
              : { result: props.result })
          },
          onEmit: {
            RequestedAssign: ({ attempt, submissionId, assignment }) =>
              SubmissionsScreenMessage.RequestedAssign({
                attempt,
                submissionId,
                assignment
              }),
            Closed: ({ assigned }) =>
              SubmissionsScreenMessage.ClosedAssignDialog({ assigned })
          }
        })
      )
  }
})

/**
 * The options of the submissions screen. The caller supplies the submission
 * list, the session and issue identifiers, the labels, the format functions
 * of the localized per-item texts, the optional latest assignment result and
 * select settings, and receives each assignment request as a typed event.
 * The screen starts no request and changes no submission itself.
 */
export interface SubmissionsScreenOptions<Msg> {
  readonly submissions: ReadonlyArray<Submission>
  readonly sessions: ReadonlyArray<string>
  readonly issues: ReadonlyArray<string>
  readonly labels: SubmissionsScreenLabels
  /** Formats the number of items in a group. */
  readonly formatCount: (total: number) => string
  /** Formats the sent line of one submission. */
  readonly formatSent: (submission: Submission) => string
  /** Formats the image alternative text from the page title and mark number. */
  readonly formatImageAlt: (pageTitle: string, number: number) => string
  /** Formats the assign button's accessible name from the page title. */
  readonly formatAssignPage: (pageTitle: string) => string
  /** Formats the assign dialog description from the page title. */
  readonly formatDescription: (pageTitle: string) => string
  /** Keep this screen mounted and pass false when navigating away so responses remain visible. */
  readonly active?: boolean | undefined
  readonly notificationsKeyCode?: string | undefined
  readonly select?: AssignDialogSelect | undefined
  readonly result?: AssignmentResult | undefined
  readonly onEmit?:
    | View.Child.Options<
        SubmissionsScreenShellProps,
        SubmissionsScreenEvents,
        NoInfer<Msg>
      >["onEmit"]
    | undefined
}

/**
 * The submissions overview and assignment screen. It groups the submissions
 * into the unassigned and assigned groups, newest first within each group,
 * renders one shared `SubmissionCard` per submission, and opens the shared
 * `AssignDialog` for the clicked card. The assigned group heading receives
 * focus after a successful assignment; closing the dialog returns focus to
 * its opener. The parent answers `RequestedAssign` with new submissions and
 * the latest `AssignmentResult`; the screen emits the request unchanged.
 */
export const SubmissionsScreen = <Msg>(
  h: Html.H<Msg>,
  options: SubmissionsScreenOptions<Msg>
) => {
  const labels = options.labels
  const { unassigned, assigned } = submissionGroups(options.submissions)
  const entryOf = (
    submission: Submission
  ): SubmissionCardEntry => ({
    submission,
    description: options.formatDescription(submission.pageTitle),
    labels: {
      sent: options.formatSent(submission),
      assign: labels.dialog.assign,
      assignPage: options.formatAssignPage(submission.pageTitle),
      images: submission.marks.map((_, index) =>
        options.formatImageAlt(submission.pageTitle, index + 1)
      )
    }
  })
  const groupOf = (
    isAssignedGroup: boolean,
    title: string,
    items: ReadonlyArray<Submission>
  ): SubmissionsScreenGroup => ({
    assigned: isAssignedGroup,
    title,
    count: options.formatCount(items.length),
    items: items.map(entryOf)
  })
  const props: SubmissionsScreenShellProps = {
    active: options.active ?? true,
    ...(options.notificationsKeyCode === undefined ? {} : { notificationsKeyCode: options.notificationsKeyCode }),
    groups: options.active === false ? [] : [
      groupOf(false, labels.unassigned, unassigned),
      groupOf(true, labels.assigned, assigned)
    ],
    sessions: options.sessions,
    issues: options.issues,
    labels,
    ...(options.select === undefined ? {} : { select: options.select }),
    ...(options.result === undefined ? {} : { result: options.result })
  }
  return SubmissionsScreenShell(h, {
    props,
    ...(options.onEmit === undefined ? {} : { onEmit: options.onEmit })
  })
}
