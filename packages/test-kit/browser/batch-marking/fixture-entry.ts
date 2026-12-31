export const main = `import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { Schema } from "effect"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import { AppShellProviders } from "@/components/app-providers"
import { AppHeader } from "@/components/app-header"
import { ThemeProvider } from "@/components/theme-provider"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import { SidebarProvider } from "@/components/ui/sidebar"
import { feedback } from "@/lib/desk-context"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider } from "@easter-review-desk/review-state/lib/desk-context"
import { BatchScreen } from "@/screens/batch"
import "./fixture.css"

async function mount() {
  const root = document.getElementById("root")
  const id = new URLSearchParams(location.search).get("review")
  if (!root || !id) throw new Error("Missing batch fixture input")
  const response = await fetch("/fixture/state/" + encodeURIComponent(id))
  if (!response.ok) throw new Error("Could not read the stored batch")
  const stored = await response.json()
  const review = Schema.decodeUnknownSync(Batch)({
    ...stored,
    title: "Admin oldalak",
    question: "Rendben vannak az admin oldalak?",
    issueKey: "SHOP",
    sessionId: "review-session",
    page: "Admin oldalak",
    tags: [],
    rounds: [],
    options: [],
    comments: [],
    kind: "batch",
    createdAt: "2026-01-01T00:00:00.000Z",
  })
  await createTranslations()
  createRoot(root).render(
    <ThemeProvider>
      <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={{
        reviews: [review], decisions: [], sessions: [], submissions: [], issues: [],
        now: review.createdAt, screen: { name: "review", reviewId: id },
      }}>
        <AppShellProviders>
          <LeaveGuardProvider dialog={LeaveDialog}>
            <SidebarProvider>
              <main className="min-w-0 flex-1">
                <AppHeader />
                <BatchScreen review={review} />
              </main>
            </SidebarProvider>
          </LeaveGuardProvider>
        </AppShellProviders>
      </DeskProvider>
    </ThemeProvider>
  )
}

void mount().catch((error: unknown) => {
  document.body.textContent = String(error)
})
`
