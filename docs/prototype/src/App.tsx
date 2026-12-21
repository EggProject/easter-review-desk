import { Consent } from "@/screens/consent"
import { SignOut } from "@/lib/sign-out"
import { CaptureProvider } from "@/components/review/html/capture-provider"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import { useState } from "react"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import { InboxFilterProvider } from "@/components/inbox-filter-context"
import { ScrollArea } from "@/components/ui/scroll-area"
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
import { SignIn } from "@/screens/sign-in"
import { ExtensionSettings } from "@/screens/extension-settings"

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
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          {/* relative: a visually hidden text is absolutely positioned, and must scroll with this content */}
          <div className="relative flex min-h-full flex-col">
            <AppHeader onSearch={() => setSearchOpen(true)} />
            {screen}
          </div>
        </ScrollArea>
      </SidebarInset>
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
      <KeyboardHelp open={helpOpen} onOpenChange={setHelpOpen} />
    </SidebarProvider>
  )
}
export function App() {
  const [initial] = useState(() =>
    new URLSearchParams(window.location.search).get("screen")
  )
  const [signedIn, setSignedIn] = useState(initial !== "signin")
  if (initial === "consent") return <Consent decide={(accept) => { location.search = accept ? "" : "?screen=signin" }} />
  if (initial === "extension") return <ExtensionSettings />
  if (!signedIn) return <SignIn onSignIn={() => setSignedIn(true)} />
  return (
    <DeskProvider search={window.location.search}>
      <CaptureProvider>
        <LeaveGuardProvider>
          <TooltipProvider>
            <Toaster>
              <InboxFilterProvider>
                <SignOut value={() => setSignedIn(false)}>
                  <AppShell />
                </SignOut>
              </InboxFilterProvider>
            </Toaster>
          </TooltipProvider>
        </LeaveGuardProvider>
      </CaptureProvider>
    </DeskProvider>
  )
}
export default App
