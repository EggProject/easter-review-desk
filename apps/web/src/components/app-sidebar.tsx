import { ClipboardCheck } from "lucide-react"
import { ArrivalNotifier } from "@/components/notifications/arrival-notifier"
import { EnableNotifications } from "@/components/notifications/enable-notifications"
import { useDesk } from "@/lib/desk-context"
import { useTheme } from "@/components/theme-provider"
import { NavIssues, NavMain } from "@/components/nav-main"
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarRail,
} from "@/components/ui/sidebar"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
export function AppSidebar() {
  const { state } = useDesk()
  return (
    <Sidebar collapsible="icon">
      <ArrivalNotifier />
      <SidebarHeader>
        <div className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
          <ClipboardCheck />
          <span className="group-data-[collapsible=icon]:hidden">
            Review Desk
          </span>
        </div>
        <div className="group-data-[collapsible=icon]:hidden">
          {state.sessions.length} session küld tételt
        </div>
      </SidebarHeader>
      <SidebarContent>
        <NavMain />
        <NavIssues />
      </SidebarContent>
      <AppSidebarFooter />
      <SidebarRail
        aria-label="Oldalsáv nyitása és zárása"
        title="Oldalsáv nyitása és zárása"
      />
    </Sidebar>
  )
}

function AppSidebarFooter() {
  const { theme, setTheme } = useTheme()
  return (
    <SidebarFooter className="group-data-[collapsible=icon]:hidden">
      <ToggleGroup
        aria-label="Téma"
        value={[theme]}
        onValueChange={(values) => {
          const value = values[0]
          if (value === "light" || value === "dark" || value === "system")
            setTheme(value)
        }}
      >
        <ToggleGroupItem value="light">Világos</ToggleGroupItem>
        <ToggleGroupItem value="dark">Sötét</ToggleGroupItem>
        <ToggleGroupItem value="system">Rendszer</ToggleGroupItem>
      </ToggleGroup>
      <EnableNotifications />
    </SidebarFooter>
  )
}
