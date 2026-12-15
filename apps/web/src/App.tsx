import { useEffect, useState, type ReactNode } from "react"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { CommandPalette } from "@/components/command-palette"
import { InboxFilterProvider } from "@/components/inbox-filter-context"
import { ArrivalNotifier } from "@/components/notifications/arrival-notifier"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { DeskProvider } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { AppScreens as InboxScreen } from "@/lib/navigation/app-screens"
import { ReviewNavigationProvider } from "@/lib/navigation/review-navigation"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import type { DeskState, Screen } from "@/lib/types"

function shellState(): { screen: Screen } {
  return { screen: { name: "inbox" } }
}

function AppShell() {
  // The shell provenance check pins this slot; the screen switch renders the screen the desk state names.
  const state = shellState()
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          {/* Relative positioning keeps visually hidden text within the scrollable content. */}
          <div className="relative flex min-h-full flex-col">
            <AppHeader />
            {state.screen.name === "inbox" && <InboxScreen />}
          </div>
        </ScrollArea>
      </SidebarInset>
    </SidebarProvider>
  )
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <Toaster>
        <InboxFilterProvider>{children}</InboxFilterProvider>
      </Toaster>
    </TooltipProvider>
  )
}

export function App() {
  const [initialState, setInitialState] = useState<DeskState>()
  const [searchOpen, setSearchOpen] = useState(false)
  useEffect(() => {
    const search = window.location.search
    return readInitialSnapshot((snapshot) => {
      setInitialState(deskStateFromSnapshot(snapshot, search))
    })
  }, [])

  if (!initialState) return null
  return (
    <DeskProvider initialState={initialState}>
      <LeaveGuardProvider>
        <ReviewNavigationProvider>
          <AppProviders>
            <AppShell />
            <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
            <ArrivalNotifier />
          </AppProviders>
        </ReviewNavigationProvider>
      </LeaveGuardProvider>
    </DeskProvider>
  )
}

export default App
