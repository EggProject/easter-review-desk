import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { waitingCount } from "@easter-review-desk/review-state/lib/review-logic"
import { unassignedCount } from "@easter-review-desk/review-state/lib/submission-view"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/review-state"
import { applicationLabels } from "@easter-review-desk/translations/labels"
import type { AppHeaderProps } from "@easter-review-desk/ui-app-header/app-header"
import type { AppSidebarImages, AppSidebarProps } from "@easter-review-desk/ui-app-sidebar/app-sidebar"
import type { NavMainScreen } from "@easter-review-desk/ui-nav-main/nav-main"
import type { ThemeSwitcherMode } from "@easter-review-desk/ui-theme-switcher/theme-switcher"
import { accountLabels } from "./desk-auth.ts"
import { deskComparison } from "./desk-samples.ts"
import { reviewExampleNow } from "./review-decisions.ts"

export function deskState(screen: NavMainScreen) {
  return deskStateFromSnapshot(deskComparison, { name: screen }, reviewExampleNow)
}

export async function navigation(language: Language, images: AppSidebarImages) {
  const translations = await createTranslations(language)
  const translate = translations.getFixedT(language, "web")
  const common = applicationLabels(translations.getFixedT(language))
  const screens = {
    inbox: translate("navigation.inbox"),
    decisions: translate("navigation.decisions"),
    submissions: translate("navigation.submissions"),
  }
  const header = (name: NavMainScreen): AppHeaderProps => ({
    screen: { name },
    labels: {
      ...screens,
      toggleSidebar: translate("navigation.toggleSidebar"),
      toggleSidebarLabel: translate("ui.toggleSidebar"),
      breadcrumb: translate("navigation.breadcrumb"),
    },
    account: { labels: accountLabels(translate), keys: [] },
  })
  function sidebar(
    name: NavMainScreen, issueKey: string | undefined, mode: ThemeSwitcherMode, notifications: boolean,
  ): AppSidebarProps {
    const state = deskState(name)
    const unassigned = unassignedCount(state)
    return {
      images,
      labels: {
        brand: common.brand,
        sessions: translate("navigation.sessions", { count: state.sessions.length }).split(/<\/?part>/gu).filter(Boolean),
        keys: translate("navigation.keys.title"),
        toggleSidebar: translate("navigation.toggleSidebar"),
        sidebar: translate("ui.sidebar"),
        mobileSidebar: translate("ui.mobileSidebar"),
      },
      navigation: {
        labels: { ...screens, work: translate("navigation.work") },
        inbox: { active: name === "inbox", badge: translate("number", { value: waitingCount(state) }) },
        decisions: { active: name === "decisions" },
        submissions: {
          active: name === "submissions",
          ...(unassigned > 0 ? { badge: translate("number", { value: unassigned }) } : {}),
        },
      },
      issues: {
        labels: { issues: translate("navigation.issues") },
        issues: state.issues.map(issue => ({
          key: issue.key,
          label: issue.title ? issue.key + " " + issue.title : issue.key,
          active: issueKey === issue.key,
          badge: translate("number", {
            value: state.reviews.filter(item => item.issueKey === issue.key && item.status === "waiting-user").length,
          }),
        })),
      },
      themeSwitcher: {
        mode, language, saving: false,
        labels: {
          mode: translate("mode"),
          light: translate("modes.light"),
          dark: translate("modes.dark"),
          system: translate("modes.system"),
          language: common.language,
          languageNames: common.languageNames,
        },
      },
      notifications: { visible: notifications, label: translate("navigation.notifications.enable") },
    }
  }
  return { header, sidebar, screens, translate }
}
