import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel
} from "@easter-review-desk/ui-sidebar/sidebar"
import {
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem
} from "@easter-review-desk/ui-sidebar/sidebar-menu"

const INBOX_ICON_CLASS = "lucide lucide-inbox"
const INBOX_LINE = "22 12 16 12 14 15 10 15 8 12 2 12"
const INBOX_PATH = "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11"
const DECISIONS_ICON_CLASS = "lucide lucide-circle-check-big lucide-check-circle"
const DECISIONS_PATH = "M21.801 10A10 10 0 1 1 17 3.335"
const CHECK_PATH = "m9 11 3 3L22 4"
const SUBMISSIONS_ICON_CLASS = "lucide lucide-send"
const SUBMISSIONS_PATH = "M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z"
const ARROW_PATH = "M20.7 3.3 9.34 14.66"
const NAVIGATION_CLASS = "review-desk-nav-main"
const INBOX_KEY = "inbox"
const LABEL_CLASS = "review-desk-nav-label"
const DECISIONS_KEY = "decisions"
const SUBMISSIONS_KEY = "submissions"
const ISSUES_CLASS = "review-desk-nav-issues"
const ISSUES_MENU_CLASS = "review-desk-nav-issues-menu"

const SVG_ATTRIBUTES = {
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

const inboxIcon = <Message>(h: Html.H<Message>) =>
  h.svg
    .class(INBOX_ICON_CLASS)
    .attrs(SVG_ATTRIBUTES)
    .children(
      h.polyline.attr(
        "points",
        INBOX_LINE
      ),
      h.path.attr(
        "d",
        INBOX_PATH
      )
    )

const decisionsIcon = <Message>(h: Html.H<Message>) =>
  h.svg
    .class(DECISIONS_ICON_CLASS)
    .attrs(SVG_ATTRIBUTES)
    .children(
      h.path.attr("d", DECISIONS_PATH),
      h.path.attr("d", CHECK_PATH)
    )

const submissionsIcon = <Message>(h: Html.H<Message>) =>
  h.svg
    .class(SUBMISSIONS_ICON_CLASS)
    .attrs(SVG_ATTRIBUTES)
    .children(
      h.path.attr(
        "d",
        SUBMISSIONS_PATH
      ),
      h.path.attr("d", ARROW_PATH)
    )

export const NavMainLabels = Schema.Struct({
  work: Schema.NonEmptyString,
  inbox: Schema.NonEmptyString,
  decisions: Schema.NonEmptyString,
  submissions: Schema.NonEmptyString
})
export type NavMainLabels = typeof NavMainLabels.Type

export const NavMainItemState = Schema.Struct({
  active: Schema.Boolean,
  badge: Schema.optional(Schema.NonEmptyString)
})
export type NavMainItemState = typeof NavMainItemState.Type

export const NavMainProps = Schema.Struct({
  labels: NavMainLabels,
  inbox: NavMainItemState,
  decisions: NavMainItemState,
  submissions: NavMainItemState
})
export type NavMainProps = typeof NavMainProps.Type

export const NavMainScreen = Schema.Literals([
  "inbox",
  "decisions",
  "submissions"
])
export type NavMainScreen = typeof NavMainScreen.Type

export const NavMainEvents = UiSchema.TaggedEnum({
  RequestedScreen: { screen: NavMainScreen }
})
export type NavMainEvents = typeof NavMainEvents.Type

const NavMainMessage = UiSchema.TaggedEnum({
  PressedInbox: {},
  PressedDecisions: {},
  PressedSubmissions: {}
})

export const NavMain = Html.component({
  name: "NavMain",
  props: NavMainProps,
  model: Schema.Null,
  message: NavMainMessage,
  events: NavMainEvents
}).make({
  init: () => null,
  update: {
    PressedInbox: ($) =>
      $.emit(NavMainEvents.RequestedScreen({ screen: "inbox" })),
    PressedDecisions: ($) =>
      $.emit(NavMainEvents.RequestedScreen({ screen: "decisions" })),
    PressedSubmissions: ($) =>
      $.emit(NavMainEvents.RequestedScreen({ screen: "submissions" }))
  },
  view: (h) => {
    const { decisions, inbox, labels, submissions } = h.props
    return SidebarGroup(h)
      .class(NAVIGATION_CLASS)
      .children(
        SidebarGroupLabel(h).children(labels.work),
        SidebarGroupContent(h).children(
          SidebarMenu(h).children(
            SidebarMenuItem(h).children(
              SidebarMenuButton(h, {
                key: INBOX_KEY,
                props: {
                  isActive: inbox.active,
                  tooltip: labels.inbox
                },
                onEmit: {
                  Pressed: () => NavMainMessage.PressedInbox()
                },
                slots: {
                  content: [
                    inboxIcon(h),
                    h.span
                      .class(LABEL_CLASS)
                      .children(labels.inbox)
                  ]
                }
              }),
              inbox.badge === undefined
                ? undefined
                : SidebarMenuBadge(h).children(inbox.badge)
            ),
            SidebarMenuItem(h).children(
              SidebarMenuButton(h, {
                key: DECISIONS_KEY,
                props: {
                  isActive: decisions.active,
                  tooltip: labels.decisions
                },
                onEmit: {
                  Pressed: () => NavMainMessage.PressedDecisions()
                },
                slots: {
                  content: [
                    decisionsIcon(h),
                    h.span
                      .class(LABEL_CLASS)
                      .children(labels.decisions)
                  ]
                }
              }),
              decisions.badge === undefined
                ? undefined
                : SidebarMenuBadge(h).children(decisions.badge)
            ),
            SidebarMenuItem(h).children(
              SidebarMenuButton(h, {
                key: SUBMISSIONS_KEY,
                props: {
                  isActive: submissions.active,
                  tooltip: labels.submissions
                },
                onEmit: {
                  Pressed: () => NavMainMessage.PressedSubmissions()
                },
                slots: {
                  content: [
                    submissionsIcon(h),
                    h.span
                      .class(LABEL_CLASS)
                      .children(labels.submissions)
                  ]
                }
              }),
              submissions.badge === undefined
                ? undefined
                : SidebarMenuBadge(h).children(submissions.badge)
            )
          )
        )
      )
  }
})

export const NavIssuesLabels = Schema.Struct({
  issues: Schema.NonEmptyString
})
export type NavIssuesLabels = typeof NavIssuesLabels.Type

export const NavIssue = Schema.Struct({
  key: Schema.NonEmptyString,
  label: Schema.NonEmptyString,
  active: Schema.Boolean,
  badge: Schema.optional(Schema.NonEmptyString)
})
export type NavIssue = typeof NavIssue.Type

export const NavIssuesProps = Schema.Struct({
  labels: NavIssuesLabels,
  issues: Schema.Array(NavIssue)
})
export type NavIssuesProps = typeof NavIssuesProps.Type

export const NavIssuesEvents = UiSchema.TaggedEnum({
  RequestedIssue: { key: Schema.NonEmptyString }
})
export type NavIssuesEvents = typeof NavIssuesEvents.Type

const NavIssuesMessage = UiSchema.TaggedEnum({
  PressedIssue: { key: Schema.String }
})

export const NavIssues = Html.component({
  name: "NavIssues",
  props: NavIssuesProps,
  model: Schema.Null,
  message: NavIssuesMessage,
  events: NavIssuesEvents
}).make({
  init: () => null,
  update: {
    PressedIssue: ($, { key }) =>
      $.emit(NavIssuesEvents.RequestedIssue({ key }))
  },
  view: (h) =>
    SidebarGroup(h)
      .class(ISSUES_CLASS)
      .children(
        SidebarGroupLabel(h).children(h.props.labels.issues),
        SidebarGroupContent(h).children(
          SidebarMenu(h)
            .class(ISSUES_MENU_CLASS)
            .children(
              h.props.issues.map((issue) =>
                SidebarMenuItem(h).key(issue.key).children(
                  SidebarMenuButton(h, {
                    key: issue.key,
                    props: { isActive: issue.active },
                    onEmit: {
                      Pressed: () =>
                        NavIssuesMessage.PressedIssue({ key: issue.key })
                    },
                    slots: {
                      content: [
                        h.span
                          .class(LABEL_CLASS)
                          .children(issue.label)
                      ]
                    }
                  }),
                  issue.badge === undefined
                    ? undefined
                    : SidebarMenuBadge(h).children(issue.badge)
                )
              )
            )
        )
      )
})
