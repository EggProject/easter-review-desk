import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { Button } from "@easter-review-desk/ui-button/button"
import {
  EnableNotifications,
  EnableNotificationsProps
} from "@easter-review-desk/ui-enable-notifications/enable-notifications"
import {
  NavIssues,
  NavIssuesProps,
  NavMain,
  NavMainProps,
  NavMainScreen
} from "@easter-review-desk/ui-nav-main/nav-main"
import { ReviewDeskLogo } from "@easter-review-desk/ui-review-desk-logo/review-desk-logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail
} from "@easter-review-desk/ui-sidebar/sidebar"
import {
  ThemeSwitcher,
  ThemeSwitcherMode,
  ThemeSwitcherProps
} from "@easter-review-desk/ui-theme-switcher/theme-switcher"

const BRAND_CLASS = "review-desk-app-sidebar-brand"
const WORDMARK_CLASS = "review-desk-app-sidebar-wordmark"
const MARK_CLASS = "review-desk-app-sidebar-mark"
const SESSIONS_CLASS = "review-desk-app-sidebar-sessions"
const FOOTER_CLASS = "review-desk-app-sidebar-footer"
const HELP_VARIANT = "ghost"
const HELP_CLASS = "review-desk-app-sidebar-help"

export const AppSidebarImages = Schema.Struct({
  logo: Schema.NonEmptyString,
  inverseLogo: Schema.NonEmptyString,
  mark: Schema.NonEmptyString
})
export type AppSidebarImages = typeof AppSidebarImages.Type

export const AppSidebarLabels = Schema.Struct({
  brand: Schema.NonEmptyString,
  sessions: Schema.Array(Schema.NonEmptyString),
  keys: Schema.NonEmptyString,
  toggleSidebar: Schema.NonEmptyString,
  sidebar: Schema.NonEmptyString,
  mobileSidebar: Schema.NonEmptyString
})
export type AppSidebarLabels = typeof AppSidebarLabels.Type

export const AppSidebarProps = Schema.Struct({
  images: AppSidebarImages,
  labels: AppSidebarLabels,
  navigation: NavMainProps,
  issues: NavIssuesProps,
  themeSwitcher: ThemeSwitcherProps,
  notifications: EnableNotificationsProps
})
export type AppSidebarProps = typeof AppSidebarProps.Type

export const AppSidebarEvents = UiSchema.TaggedEnum({
  RequestedScreen: { screen: NavMainScreen },
  RequestedIssue: { key: Schema.NonEmptyString },
  RequestedModeChange: { mode: ThemeSwitcherMode },
  RequestedLanguageChange: { language: Language },
  RequestedPermission: {},
  RequestedHelp: {}
})
export type AppSidebarEvents = typeof AppSidebarEvents.Type

const AppSidebarMessage = UiSchema.TaggedEnum({
  SelectedScreen: { screen: NavMainScreen },
  SelectedIssue: { key: Schema.NonEmptyString },
  SelectedMode: { mode: ThemeSwitcherMode },
  SelectedLanguage: { language: Language },
  RequestedNotifications: {},
  PressedHelp: {}
})

export const AppSidebar = Html.component({
  name: "AppSidebar",
  props: AppSidebarProps,
  model: Schema.Null,
  message: AppSidebarMessage,
  events: AppSidebarEvents
}).make({
  init: () => null,
  update: {
    SelectedScreen: ($, { screen }) =>
      $.emit(AppSidebarEvents.RequestedScreen({ screen })),
    SelectedIssue: ($, { key }) =>
      $.emit(AppSidebarEvents.RequestedIssue({ key })),
    SelectedMode: ($, { mode }) =>
      $.emit(AppSidebarEvents.RequestedModeChange({ mode })),
    SelectedLanguage: ($, { language }) =>
      $.emit(AppSidebarEvents.RequestedLanguageChange({ language })),
    RequestedNotifications: ($) =>
      $.emit(AppSidebarEvents.RequestedPermission()),
    PressedHelp: ($) => $.emit(AppSidebarEvents.RequestedHelp())
  },
  view: (h) => {
    const { images, labels } = h.props
    return Sidebar(h, {
      props: {
        collapsible: "icon",
        mobileTitle: labels.sidebar,
        mobileDescription: labels.mobileSidebar
      },
      slots: {
        content: [
          SidebarHeader(h).children(
            h.div
              .class(BRAND_CLASS)
              .attr("role", "img")
              .attr("aria-label", labels.brand)
              .children(
                ReviewDeskLogo(h, {
                  images,
                  variant: "wordmark"
                }).class(WORDMARK_CLASS),
                ReviewDeskLogo(h, {
                  images,
                  variant: "mark"
                }).class(MARK_CLASS)
              ),
            h.div
              .class(SESSIONS_CLASS)
              .children(labels.sessions.map(part => h.span.children(part)))
          ),
          SidebarContent(h).children(
            NavMain(h, {
              props: h.props.navigation,
              onEmit: {
                RequestedScreen: ({ screen }) =>
                  AppSidebarMessage.SelectedScreen({ screen })
              }
            }),
            NavIssues(h, {
              props: h.props.issues,
              onEmit: {
                RequestedIssue: ({ key }) =>
                  AppSidebarMessage.SelectedIssue({ key })
              }
            })
          ),
          SidebarFooter(h)
            .class(FOOTER_CLASS)
            .children(
              ThemeSwitcher(h, {
                props: h.props.themeSwitcher,
                onEmit: {
                  RequestedModeChange: ({ mode }) =>
                    AppSidebarMessage.SelectedMode({ mode }),
                  RequestedLanguageChange: ({ language }) =>
                    AppSidebarMessage.SelectedLanguage({ language })
                }
              }),
              Button(h, {
                onPress: AppSidebarMessage.PressedHelp()
              })
                .attr("data-slot", "button")
                .attr("data-variant", HELP_VARIANT)
                .class(HELP_CLASS)
                .children(labels.keys),
              EnableNotifications(h, {
                props: h.props.notifications,
                onEmit: {
                  RequestedPermission: () =>
                    AppSidebarMessage.RequestedNotifications()
                }
              })
            ),
          SidebarRail(h, { props: { label: labels.toggleSidebar } })
        ]
      }
    })
  }
})
