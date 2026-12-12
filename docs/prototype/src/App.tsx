import { CaptureProvider } from "@/components/review/html/capture-provider"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import { useState } from "react"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import { InboxFilterProvider } from "@/components/inbox-filter-context"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/toast"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { AppHeader } from "@/components/app-header"
import { CommandPalette } from "@/components/command-palette"
import { KeyboardHelp } from "@/components/keyboard-help"
import { InboxScreen } from "@/screens/inbox"
import { ReviewScreen } from "@/screens/review"
import { SubmissionsScreen } from "@/screens/submissions"
import { DecisionsScreen } from "@/screens/decisions"
function AppShell() {
  const { state } = useDesk()
  const [searchOpen, setSearchOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  let screen = <InboxScreen />
  if (state.screen.name === "review")
    screen = (
      <ReviewScreen
        key={state.screen.reviewId}
        reviewId={state.screen.reviewId}
      />
    )
  if (state.screen.name === "decisions") screen = <DecisionsScreen />
  if (state.screen.name === "submissions") screen = <SubmissionsScreen />
  return (
    <SidebarProvider>
      <AppSidebar onHelp={() => setHelpOpen(true)} />
      <SidebarInset>
        <AppHeader onSearch={() => setSearchOpen(true)} />
        {screen}
      </SidebarInset>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
      <KeyboardHelp open={helpOpen} onOpenChange={setHelpOpen} />
    </SidebarProvider>
  )
}
export function App() {
  return (
    <DeskProvider search={window.location.search}>
      <CaptureProvider>
        <LeaveGuardProvider>
          <TooltipProvider>
            <Toaster>
              <InboxFilterProvider>
                <AppShell />
              </InboxFilterProvider>
            </Toaster>
          </TooltipProvider>
        </LeaveGuardProvider>
      </CaptureProvider>
    </DeskProvider>
  )
}
export default App
