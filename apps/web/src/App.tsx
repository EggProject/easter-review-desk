import { useEffect, useState, type ReactNode } from "react"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { InboxFilterProvider } from "@/components/inbox-filter-context"
import { ArrivalNotifier } from "@/components/notifications/arrival-notifier"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import type { DeskState } from "@/lib/types"
import { InboxScreen } from "@/screens/inbox"

function AppShell() {
  const { state } = useDesk()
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
  useEffect(() => {
    const search = window.location.search
    return readInitialSnapshot((snapshot) => {
      setInitialState(deskStateFromSnapshot(snapshot, search))
    })
  }, [])

  if (!initialState) return null
  return (
    <DeskProvider initialState={initialState}>
      <AppProviders>
        <AppShell />
        <ArrivalNotifier />
      </AppProviders>
    </DeskProvider>
  )
}

export default App
