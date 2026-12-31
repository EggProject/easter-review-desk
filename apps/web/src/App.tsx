import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { useState } from "react"
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { AppHeader } from "@/components/app-header"
import { AppShellProviders } from "@/components/app-providers"
import { feedback } from "@/lib/desk-context"
import { LeaveDialog } from "@/components/review/leave-guard"
import { AppReady } from "@/components/app-ready"
import { AppSidebar } from "@/components/app-sidebar"
import { CommandPalette } from "@/components/command-palette"
import { KeyboardHelp } from "@/components/keyboard-help"
import { ArrivalNotifier } from "@/components/notifications/arrival-notifier"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { AppProviders, useDesk, useLeaveGuard, type Screen } from "@easter-review-desk/review-state/review-state"
import { DecisionsScreen } from "@/screens/decisions"
import { InboxScreen } from "@/screens/inbox"
import { ReviewScreen } from "@/screens/review"
import { SubmissionsScreen } from "@/screens/submissions"

function AppShell() {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const [searchOpen, setSearchOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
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
      <AppSidebar onHelp={() => { setHelpOpen(true) }} />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          {/* Relative positioning keeps visually hidden text within the scrollable content. */}
          <ScrollAreaPrimitive.Content className="relative flex min-h-full flex-col" style={{ minWidth: "auto" }}>
            <AppHeader>
              <Button variant="outline" className="ml-auto" onClick={() => { setSearchOpen(true) }}>
                {t("navigation.search")}{" "}
                <Kbd data-icon="inline-end" className="translate-x-0.5">
                  ⌘{config.keys.palette.toUpperCase()}
                </Kbd>
              </Button>
            </AppHeader>
            {screen}
          </ScrollAreaPrimitive.Content>
        </ScrollArea>
      </SidebarInset>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
      <KeyboardHelp open={helpOpen} onOpenChange={setHelpOpen} />
    </SidebarProvider>
  )
}

export function App() {
  return (
    <AppProviders feedback={feedback} dialog={LeaveDialog} initialScreen={initialScreenFromSearch}>
      <AppShellProviders>
        <AppShell />
        <AppReady />
        <ArrivalNotifier />
      </AppShellProviders>
    </AppProviders>
  )
}

export default App
