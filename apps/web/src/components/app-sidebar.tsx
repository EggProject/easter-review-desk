import { ReviewDeskLogo } from "@/components/review-desk-logo"
import { EnableNotifications } from "@/components/notifications/enable-notifications"
import { useDesk } from "@/lib/desk-context"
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
  const { state } = useDesk()
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div role="img" aria-label="Review Desk" className="flex items-center group-data-[collapsible=icon]:justify-center">
          <ReviewDeskLogo variant="wordmark" className="h-6 group-data-[collapsible=icon]:hidden" />
          <ReviewDeskLogo variant="mark" className="hidden size-6 group-data-[collapsible=icon]:block" />
        </div>
        <div className="group-data-[collapsible=icon]:hidden">
          {state.sessions.length} session küld tételt
        </div>
      </SidebarHeader>
      <SidebarContent>
        <NavMain />
        <NavIssues />
      </SidebarContent>
      <AppSidebarFooter onHelp={onHelp} />
      <SidebarRail
        aria-label="Oldalsáv nyitása és zárása"
        title="Oldalsáv nyitása és zárása"
      />
    </Sidebar>
  )
}

function AppSidebarFooter({ onHelp }: SidebarProps) {
  return (
    <SidebarFooter className="group-data-[collapsible=icon]:hidden">
      <ThemeSwitcher />
      <Button variant="ghost" onClick={onHelp}>
        Billentyűk
      </Button>
      <EnableNotifications />
    </SidebarFooter>
  )
}
