import { useEffect, useState, type ReactNode } from "react"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { CommandPalette } from "@/components/command-palette"
import { InboxFilterProvider } from "@/components/inbox-filter-context"
import { ArrivalNotifier } from "@/components/notifications/arrival-notifier"
import { LeaveGuardProvider, useLeaveGuard } from "@/components/review/leave-guard"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import type { DeskState, Screen } from "@/lib/types"
import { DecisionsScreen } from "@/screens/decisions"
import { InboxScreen } from "@/screens/inbox"
import { ReviewScreen } from "@/screens/review"
import { SubmissionsScreen } from "@/screens/submissions"

function AppShell() {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const [searchOpen, setSearchOpen] = useState(false)
  const [archived, setArchived] = useState<{ screen: Screen; decisionId: string }>()

  function openArchivedReview(reviewId: string, decisionId: string) {
    const target: Screen = { name: "review", reviewId }
    openScreen(target, () => { setArchived({ screen: target, decisionId }) })
  }

  // The archive applies to this opening, even when the same item is later opened as current.
  const decisionId = archived?.screen === state.screen ? archived.decisionId : undefined
  let screen = <InboxScreen />
  if (state.screen.name === "review")
    screen = (
      <ReviewScreen
        key={state.screen.reviewId}
        reviewId={state.screen.reviewId}
        {...(decisionId === undefined ? {} : { decisionId })}
      />
    )
  if (state.screen.name === "decisions") screen = <DecisionsScreen onOpenReview={openArchivedReview} />
  if (state.screen.name === "submissions") screen = <SubmissionsScreen />
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          {/* Relative positioning keeps visually hidden text within the scrollable content. */}
          <div
            className="relative flex min-h-full flex-col"
            data-review-id={state.screen.name === "review" ? state.screen.reviewId : undefined}
          >
            <AppHeader />
            {screen}
          </div>
        </ScrollArea>
      </SidebarInset>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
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
      <LeaveGuardProvider>
        <AppProviders>
          <AppShell />
          <ArrivalNotifier />
        </AppProviders>
      </LeaveGuardProvider>
    </DeskProvider>
  )
}

export default App
