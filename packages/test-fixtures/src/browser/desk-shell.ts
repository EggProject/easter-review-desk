import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { config } from "@easter-review-desk/review-state/config"
import { issueAfterClick } from "@easter-review-desk/review-state/lib/review-logic"
import { AppHeader } from "@easter-review-desk/ui-app-header/app-header"
import { AppReady } from "@easter-review-desk/ui-app-ready/app-ready"
import { AppSidebar, type AppSidebarImages } from "@easter-review-desk/ui-app-sidebar/app-sidebar"
import { ArrivalNotifier } from "@easter-review-desk/ui-arrival-notifier/arrival-notifier"
import { Button } from "@easter-review-desk/ui-button/button"
import { CommandPalette } from "@easter-review-desk/ui-command-palette/command-palette"
import { Kbd } from "@easter-review-desk/ui-kbd/kbd"
import { KeyboardHelp } from "@easter-review-desk/ui-keyboard-help/keyboard-help"
import { NavMainScreen } from "@easter-review-desk/ui-nav-main/nav-main"
import { ScrollArea } from "@easter-review-desk/ui-scroll-area/scroll-area"
import { SidebarInset, SidebarProvider } from "@easter-review-desk/ui-sidebar/sidebar"
import { ThemeSwitcherMode } from "@easter-review-desk/ui-theme-switcher/theme-switcher"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html, HtmlSubscription } from "effect/ui/html"
import { decisionsView } from "./desk-decisions.ts"
import { keyboardHelp, searchPalette } from "./desk-dialogs.ts"
import { inboxView } from "./desk-inbox.ts"
import { deskState, navigation } from "./desk-navigation.ts"
import { deskSettings, type DeskSettings } from "./desk-settings.ts"
import { submissionsView } from "./desk-submissions.ts"

const mobileQuery = "(max-width: 767px)"
const ShellMessage = UiSchema.TaggedEnum({
  ChangedMobile: { mobile: Schema.Boolean },
  Selected: { screen: NavMainScreen },
  ToggledIssue: { key: Schema.String },
  ChangedIssue: { issue: Schema.NullOr(Schema.String) },
  ToggledSearch: { open: Schema.Boolean },
  Edited: { query: Schema.String },
  ToggledHelp: { open: Schema.Boolean },
  ChangedMode: { mode: ThemeSwitcherMode },
  ChangedLanguage: { language: Language },
  DismissedPermission: {},
  Ready: {},
  OpenedReview: { reviewId: Schema.String },
})

const ShellEvents = UiSchema.TaggedEnum({
  ModeChanged: { mode: ThemeSwitcherMode },
  LanguageChanged: { language: Language },
  Ready: {},
  OpenedReview: { reviewId: Schema.String },
})

async function deskContent(language: Language, images: AppSidebarImages, settings: DeskSettings, page: Document) {
  const links = await navigation(language, images)
  return {
    ...links,
    inbox: inboxView(links.translate, settings, page),
    decisions: decisionsView(links.translate, settings),
    submissions: submissionsView(links.translate, settings),
  }
}

export async function shellExample(language: Language, root: HTMLElement, images: AppSidebarImages) {
  const settings = await deskSettings(root)
  const content = {
    hu: await deskContent("hu", images, settings, root.ownerDocument),
    en: await deskContent("en", images, settings, root.ownerDocument),
  }
  const page = root.ownerDocument
  const screen = page.defaultView
  const mode = page.documentElement.dataset.mode
  const initialWide = screen?.matchMedia(settings.wideQuery).matches ?? false
  const ShellExample = Html.component({
    name: "ShellExample",
    props: Schema.Struct({
      language: Language,
      mobile: Schema.Boolean,
      mode: ThemeSwitcherMode,
      askable: Schema.Boolean,
      hasSplash: Schema.Boolean,
    }),
    model: Schema.Struct({
      screen: NavMainScreen,
      mobile: Schema.Boolean,
      issue: Schema.NullOr(Schema.String),
      search: Schema.Boolean,
      query: Schema.String,
      help: Schema.Boolean,
      language: Language,
      mode: ThemeSwitcherMode,
      askable: Schema.Boolean,
    }),
    message: ShellMessage,
    events: ShellEvents,
  }).make({
    init: $ => ({
      screen: "inbox" as const, mobile: $.props.mobile, issue: null, search: false, query: "", help: false,
      language: $.props.language, mode: $.props.mode, askable: $.props.askable,
    }),
    update: {
      ChangedMobile: ($, { mobile }) => $.evolve({ mobile }),
      Selected: ($, { screen }) => $.evolve({ screen, search: false, query: "" }),
      ChangedIssue: ($, { issue }) => $.evolve({ issue }),
      ToggledIssue: ($, { key }) => $.evolve({
        screen: "inbox",
        issue: issueAfterClick($.model.issue ?? undefined, key, $.model.screen === "inbox") ?? null,
      }),
      ToggledSearch: ($, { open }) => $.evolve({ search: open, query: open ? $.model.query : "" }),
      Edited: ($, { query }) => $.evolve({ query }),
      ToggledHelp: ($, { open }) => $.evolve({ help: open }),
      ChangedMode: ($, { mode }) => $.evolve({ mode }).emit(ShellEvents.ModeChanged({ mode })),
      ChangedLanguage: ($, { language }) => $.evolve({ language }).emit(ShellEvents.LanguageChanged({ language })),
      DismissedPermission: $ => $.evolve({ askable: false }),
      Ready: $ => $.emit(ShellEvents.Ready()),
      OpenedReview: ($, { reviewId }) =>
        $.evolve({ search: false, query: "" }).emit(ShellEvents.OpenedReview({ reviewId })),
    },
    subscriptions: () => [
      HtmlSubscription.onMediaQuery(mobileQuery, mobile => ShellMessage.ChangedMobile({ mobile })),
    ],
    view: (h, model) => {
      const current = content[model.language]
      const { translate } = current
      const state = deskState(model.screen)
      const closeSearch = ShellMessage.ToggledSearch({ open: false })
      const item = model.screen === "decisions" ? current.decisions(h, {
        onEmit: { OpenReview: ({ reviewId }) => ShellMessage.OpenedReview({ reviewId }) },
      }) : model.screen === "submissions" ? undefined
        : current.inbox(h, {
          props: { issue: model.issue, initialWide },
          onEmit: {
            OpenReview: ({ reviewId }) => ShellMessage.OpenedReview({ reviewId }),
            ChangedIssue: ({ issue }) => ShellMessage.ChangedIssue({ issue }),
          },
        })
      return SidebarProvider(h, {
        props: { isMobile: model.mobile },
        onEmit: { ChangedOpen: () => undefined, ChangedMobileOpen: () => undefined },
        view: sidebar => sidebar.wrapper(h.div).children(
          AppSidebar(h, {
            props: current.sidebar(model.screen, model.issue ?? undefined, model.mode, model.askable),
            onEmit: {
              RequestedScreen: ({ screen }) => ShellMessage.Selected({ screen }),
              RequestedIssue: ({ key }) => ShellMessage.ToggledIssue({ key }),
              RequestedHelp: () => ShellMessage.ToggledHelp({ open: true }),
              RequestedModeChange: ({ mode }) => ShellMessage.ChangedMode({ mode }),
              RequestedLanguageChange: ({ language }) => ShellMessage.ChangedLanguage({ language }),
              RequestedPermission: () => ShellMessage.DismissedPermission(),
            },
          }),
          SidebarInset(h).class("desk-example-inset").children(
            ScrollArea(h, {
              class: "desk-example-scroll",
              children: [h.div.class("desk-example-content").children(
                AppHeader(h, {
                  props: current.header(model.screen),
                  slots: {
                    actions: Button(h, { variant: "outline", onPress: ShellMessage.ToggledSearch({ open: true }) })
                      .class("desk-example-search")
                      .children(
                        translate("navigation.search"), " ",
                        Kbd(h).attr("data-icon", "inline-end").children(
                          h.span.children(h.span.children("⌘"), config.keys.palette.toUpperCase()),
                        ),
                      ),
                  },
                  onEmit: {
                    RequestedOpenInbox: () => ShellMessage.Selected({ screen: "inbox" }),
                    ChangedAccountOpen: () => undefined,
                    RequestedKeyCreation: () => undefined,
                    RequestedKeyRevocation: () => undefined,
                    RequestedSignOut: () => undefined,
                  },
                }),
                item,
                current.submissions(h, { props: { active: model.screen === "submissions" } }),
              )],
            }),
          ),
          CommandPalette(h, {
            props: searchPalette(translate, state, model.search, model.query),
            onEmit: {
              QueryChanged: ({ query }) => ShellMessage.Edited({ query }),
              RequestedOpenChange: ({ open }) => ShellMessage.ToggledSearch({ open }),
              RequestedClose: () => closeSearch,
              PickedReview: ({ reviewId }) => ShellMessage.OpenedReview({ reviewId }),
              PickedDecision: () => ShellMessage.Selected({ screen: "decisions" }),
              PickedDestination: ({ destination }) => Schema.is(NavMainScreen)(destination)
                ? ShellMessage.Selected({ screen: destination }) : undefined,
              Settled: () => undefined,
            },
          }),
          KeyboardHelp(h, {
            props: keyboardHelp(translate, model.help),
            onEmit: { RequestedClose: () => ShellMessage.ToggledHelp({ open: false }), Settled: () => undefined },
          }),
          AppReady(h, {
            props: { hasSplash: h.props.hasSplash },
            onEmit: { Ready: () => ShellMessage.Ready(), Removed: () => undefined, Missing: () => undefined },
          }),
          ArrivalNotifier(h, {
            props: { reviews: state.reviews },
            onEmit: { Arrived: () => undefined },
          }),
        ),
      })
    },
  })
  return BrowserHost.mount(ShellExample, {
    language,
    mobile: screen?.matchMedia(mobileQuery).matches ?? false,
    mode: Schema.is(ThemeSwitcherMode)(mode) ? mode : "system",
    askable: screen?.isSecureContext === true && typeof Notification !== "undefined" && Notification.permission === "default",
    hasSplash: page.getElementById("splash") !== null,
  }, root, {
    onEmit: event => {
      switch (event._tag) {
        case "Ready": page.getElementById("splash")?.dispatchEvent(new Event("app-ready"))
          break
        case "LanguageChanged": page.documentElement.lang = event.language
          break
        case "ModeChanged":
          page.documentElement.dataset.mode = event.mode === "system"
            ? screen?.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
            : event.mode
          break
        case "OpenedReview": root.dataset.review = event.reviewId
          break
      }
    },
  })
}
