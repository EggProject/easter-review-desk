import { Fragment } from "react"
import { Trans, useTranslation } from "@easter-review-desk/i18n/runtime"
import { ReviewDeskLogo } from "@/components/review-desk-logo"
import { EnableNotifications } from "@/components/notifications/enable-notifications"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { NavIssues, NavMain } from "@/components/nav-main"
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarRail,
} from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"

interface SidebarProps {
  readonly onHelp: () => void
}

export function AppSidebar({ onHelp }: SidebarProps) {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div role="img" aria-label={t("brand", { ns: "common" })} className="flex items-center group-data-[collapsible=icon]:justify-center">
          <ReviewDeskLogo variant="wordmark" className="h-6 group-data-[collapsible=icon]:hidden" />
          <ReviewDeskLogo variant="mark" className="hidden size-6 group-data-[collapsible=icon]:block" />
        </div>
        <div className="group-data-[collapsible=icon]:hidden">
          <Trans ns="web" i18nKey="navigation.sessions" count={state.sessions.length} components={{ part: <Fragment /> }} />
        </div>
      </SidebarHeader>
      <SidebarContent>
        <NavMain />
        <NavIssues />
      </SidebarContent>
      <AppSidebarFooter onHelp={onHelp} />
      <SidebarRail
        aria-label={t("navigation.toggleSidebar")}
        title={t("navigation.toggleSidebar")}
      />
    </Sidebar>
  )
}

function AppSidebarFooter({ onHelp }: SidebarProps) {
  const { t } = useTranslation("web")
  return (
    <SidebarFooter className="group-data-[collapsible=icon]:hidden">
      <ThemeSwitcher />
      <Button variant="ghost" onClick={onHelp}>
        {t("navigation.keys.title")}
      </Button>
      <EnableNotifications />
    </SidebarFooter>
  )
}
