import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { AppProviders } from "@/components/app-providers"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import { ThemeProvider } from "@/components/theme-provider"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { DeskProvider } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import { SubmissionsScreen } from "@/screens/submissions"
import "./fixture.css"

await createTranslations()
const root = createRoot(document.getElementById("root"))
readInitialSnapshot((snapshot) => {
  const initialState = { ...deskStateFromSnapshot(snapshot, ""), screen: { name: "submissions" } }
  root.render(
    <ThemeProvider>
      <DeskProvider initialState={initialState}>
        <LeaveGuardProvider>
          <AppProviders>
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
          </AppProviders>
        </LeaveGuardProvider>
      </DeskProvider>
    </ThemeProvider>
  )
})
