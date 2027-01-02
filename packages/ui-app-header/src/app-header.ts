import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Account, AccountProps } from "@easter-review-desk/ui-account/account"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from "@easter-review-desk/ui-breadcrumb/breadcrumb"
import { Separator } from "@easter-review-desk/ui-separator/separator"
import { SidebarTrigger } from "@easter-review-desk/ui-sidebar/sidebar"

const CLASSES = {
  header: "review-desk-app-header",
  separator: "review-desk-app-header-separator",
  inboxLink: "review-desk-app-header-inbox-link"
} as const

/**
 * The screens the header can title, with the same shape as the review-state
 * screen. The parent resolves the optional review title from the loaded
 * review list; when it is absent the header shows the review id.
 */
export const AppHeaderScreen = Schema.Union([
  Schema.Struct({ name: Schema.Literal("inbox") }),
  Schema.Struct({
    name: Schema.Literal("review"),
    reviewId: Schema.NonEmptyString,
    title: Schema.optional(Schema.String)
  }),
  Schema.Struct({ name: Schema.Literal("decisions") }),
  Schema.Struct({ name: Schema.Literal("submissions") })
])
export type AppHeaderScreen = typeof AppHeaderScreen.Type

/**
 * The localized texts of the header. `toggleSidebar` names the sidebar
 * trigger and `toggleSidebarLabel` is its visually hidden label; `breadcrumb`
 * names the breadcrumb navigation; the other three name the screens.
 */
export const AppHeaderLabels = Schema.Struct({
  toggleSidebar: Schema.NonEmptyString,
  toggleSidebarLabel: Schema.NonEmptyString,
  breadcrumb: Schema.NonEmptyString,
  inbox: Schema.NonEmptyString,
  decisions: Schema.NonEmptyString,
  submissions: Schema.NonEmptyString
})
export type AppHeaderLabels = typeof AppHeaderLabels.Type

/**
 * The header props: the current screen, the header texts and the complete
 * props of the shared account dialog. The parent owns the account state and
 * the keys.
 */
export const AppHeaderProps = Schema.Struct({
  screen: AppHeaderScreen,
  labels: AppHeaderLabels,
  account: AccountProps
})
export type AppHeaderProps = typeof AppHeaderProps.Type

/**
 * What the header reports to its parent. `RequestedOpenInbox` comes from the
 * review breadcrumb link. The account events are forwarded with the same
 * payloads as the shared account dialog; changed opens use
 * `ChangedAccountOpen` so they cannot be confused with the sidebar state.
 */
export const AppHeaderEvents = UiSchema.TaggedEnum({
  RequestedOpenInbox: {},
  ChangedAccountOpen: { open: Schema.Boolean },
  RequestedKeyCreation: { name: Schema.String },
  RequestedKeyRevocation: { keyId: Schema.String },
  RequestedSignOut: {}
})
export type AppHeaderEvents = typeof AppHeaderEvents.Type

const AppHeaderMessage = UiSchema.TaggedEnum({
  ClickedInbox: {},
  ChangedAccountOpen: { open: Schema.Boolean },
  RequestedKeyCreation: { name: Schema.String },
  RequestedKeyRevocation: { keyId: Schema.String },
  RequestedSignOut: {}
})

const screenTitle = (
  screen: AppHeaderScreen,
  labels: AppHeaderLabels
): string => {
  if (screen.name === "review") return screen.title ?? screen.reviewId
  if (screen.name === "decisions") return labels.decisions
  if (screen.name === "submissions") return labels.submissions
  return labels.inbox
}

/**
 * The Desk application header shared by the web application and the Chrome
 * extension: the sidebar trigger, the vertical separator, the screen
 * breadcrumb, the caller's action slot and the shared account dialog. It reads
 * no application state and performs no operation; every action is reported as
 * a typed event. Its sidebar trigger requires a `SidebarProvider` above it in
 * the component tree.
 */
export const AppHeader = Html.component({
  name: "AppHeader",
  props: AppHeaderProps,
  slots: ["actions"],
  model: Schema.Struct({}),
  message: AppHeaderMessage,
  events: AppHeaderEvents
}).make({
  init: () => ({}),
  update: {
    ClickedInbox: ($) => $.emit(AppHeaderEvents.RequestedOpenInbox()),
    ChangedAccountOpen: ($, { open }) =>
      $.emit(AppHeaderEvents.ChangedAccountOpen({ open })),
    RequestedKeyCreation: ($, { name }) =>
      $.emit(AppHeaderEvents.RequestedKeyCreation({ name })),
    RequestedKeyRevocation: ($, { keyId }) =>
      $.emit(AppHeaderEvents.RequestedKeyRevocation({ keyId })),
    RequestedSignOut: ($) => $.emit(AppHeaderEvents.RequestedSignOut())
  },
  view: (h) => {
    const screen = h.props.screen
    const labels = h.props.labels

    return h.header.class(CLASSES.header).children(
      SidebarTrigger(h, {
        props: {
          label: labels.toggleSidebarLabel,
          ariaLabel: labels.toggleSidebar
        }
      }),
      Separator(h, { props: { orientation: "vertical" } }).class(
        CLASSES.separator
      ),
      Breadcrumb(h, labels.breadcrumb).children(
        BreadcrumbList(h).children(
          screen.name === "review"
            ? [
                BreadcrumbItem(h).children(
                  h.button
                    .class(CLASSES.inboxLink)
                    .attr("type", "button")
                    .attr("data-slot", "breadcrumb-link")
                    .on("click", AppHeaderMessage.ClickedInbox())
                    .children(labels.inbox)
                ),
                BreadcrumbSeparator<typeof AppHeaderMessage.Type>(h),
                BreadcrumbItem(h).children(
                  BreadcrumbPage(h).children(screenTitle(screen, labels))
                )
              ]
            : BreadcrumbItem(h).children(
                BreadcrumbPage(h).children(screenTitle(screen, labels))
              )
        )
      ),
      h.slots.actions,
      Account(h, {
        props: h.props.account,
        onEmit: {
          ChangedOpen: ({ open }) =>
            AppHeaderMessage.ChangedAccountOpen({ open }),
          RequestedKeyCreation: ({ name }) =>
            AppHeaderMessage.RequestedKeyCreation({ name }),
          RequestedKeyRevocation: ({ keyId }) =>
            AppHeaderMessage.RequestedKeyRevocation({ keyId }),
          RequestedSignOut: () => AppHeaderMessage.RequestedSignOut()
        }
      })
    )
  }
})
