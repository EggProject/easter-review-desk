import { useLeaveGuard } from "@/components/review/leave-guard"
import { ClipboardCheck } from "lucide-react"
import { useDesk } from "@/lib/desk-context"
import { arrivalReview } from "@/lib/sample-data"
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
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
export function AppSidebar({ onHelp }: { onHelp: () => void }) {
  const { state } = useDesk()
  return (
    <Sidebar collapsible="icon">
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
      <AppSidebarFooter onHelp={onHelp} />
      <SidebarRail
        aria-label="Oldalsáv nyitása és zárása"
        title="Oldalsáv nyitása és zárása"
      />
    </Sidebar>
  )
}

function AppSidebarFooter({ onHelp }: { onHelp: () => void }) {
  const { state, dispatch } = useDesk()
  const { openScreen } = useLeaveGuard()
  const { theme, setTheme } = useTheme()
  const arrival = arrivalReview()
  function arrive() {
    dispatch({ type: "simulate-arrival" })
    toast.add({
      title: "Új tétel érkezett",
      description: "Kosár ikon jelvénye a fejlécben",
      actionProps: {
        children: "Megnyitás",
        onClick: () => openScreen({ name: "review", reviewId: arrival.id }),
      },
    })
  }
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
      <Button variant="ghost" onClick={onHelp}>
        Billentyűk
      </Button>
      <Button
        variant="outline"
        disabled={state.reviews.some((review) => review.id === arrival.id)}
        onClick={arrive}
      >
        Új tétel érkezése (demó)
      </Button>
    </SidebarFooter>
  )
}
