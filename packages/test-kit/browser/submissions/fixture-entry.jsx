import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { AppShellProviders } from "@/components/app-providers"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import { ThemeProvider } from "@/components/theme-provider"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { feedback } from "@/lib/desk-context"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import { SubmissionsScreen } from "@/screens/submissions"
import "./fixture.css"

await createTranslations()
const root = createRoot(document.getElementById("root"))
readInitialSnapshot((snapshot) => {
  const initialState = { ...deskStateFromSnapshot(snapshot, ""), screen: { name: "submissions" } }
  root.render(
    <ThemeProvider>
      <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={initialState}>
        <LeaveGuardProvider dialog={LeaveDialog}>
          <AppShellProviders>
            <SidebarProvider>
              <AppSidebar />
              <SidebarInset className="h-dvh min-w-0">
                <ScrollArea className="h-full">
                  <div className="relative flex min-h-full flex-col">
                    <AppHeader />
                    <SubmissionsScreen />
                  </div>
                </ScrollArea>
              </SidebarInset>
            </SidebarProvider>
          </AppShellProviders>
        </LeaveGuardProvider>
      </DeskProvider>
    </ThemeProvider>
  )
})
