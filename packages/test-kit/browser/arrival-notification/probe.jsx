import { useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { InboxFilterProvider } from "@easter-review-desk/review-state/components/inbox-filter-context"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider, useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import { ArrivalNotifier } from "@/components/notifications/arrival-notifier"
import { ReviewFrame } from "@/components/review/review-frame"
import { ThemeProvider } from "@/components/theme-provider"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Textarea } from "@/components/ui/textarea"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { feedback } from "@/lib/desk-context"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import { InboxScreen } from "@/screens/inbox"
import "./fixture.css"

function ProbeReview({ review }) {
  const [note, setNote] = useState("")
  useReportDraft(note.trim().length > 0 ? "note" : null)
  return (
    <ReviewFrame
      review={review}
      panel={
        <div className="flex flex-col gap-2 p-4">
          <p>{review.question}</p>
          <p className="text-muted-foreground">{review.sessionId}</p>
        </div>
      }
    >
      <div className="flex flex-col gap-3 p-4">
        <p>{review.title}</p>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="draft-note">Félkész megjegyzés</FieldLabel>
            <Textarea id="draft-note" value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
        </FieldGroup>
      </div>
    </ReviewFrame>
  )
}

function ProbeShell() {
  const { state } = useDesk()
  const reviewId = state.screen.name === "review" ? state.screen.reviewId : ""
  const review = state.reviews.find(({ id }) => id === reviewId)
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          <div
            data-testid="fixture-screen"
            data-screen={state.screen.name}
            data-review-id={reviewId}
            className="relative flex min-h-full flex-col"
          >
            <AppHeader />
            {review ? <ProbeReview key={review.id} review={review} /> : <InboxScreen />}
          </div>
        </ScrollArea>
      </SidebarInset>
    </SidebarProvider>
  )
}

function DeskCommitMarker() {
  const { state } = useDesk()
  const commits = useRef(0)
  useEffect(() => {
    commits.current += 1
    document.documentElement.dataset.deskCommits = String(commits.current)
  }, [state])
  return null
}

function App() {
  const [initialState, setInitialState] = useState()
  useEffect(() => readInitialSnapshot((snapshot) => {
    setInitialState(deskStateFromSnapshot(snapshot, initialScreenFromSearch(location.search, snapshot)))
  }), [])
  if (!initialState) return null
  return (
    <ThemeProvider>
      <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={initialState}>
        <TooltipProvider>
          <LeaveGuardProvider dialog={LeaveDialog}>
            <InboxFilterProvider>
              <Toaster><ProbeShell /><ArrivalNotifier /><DeskCommitMarker /></Toaster>
            </InboxFilterProvider>
          </LeaveGuardProvider>
        </TooltipProvider>
      </DeskProvider>
    </ThemeProvider>
  )
}

const root = document.getElementById("root")
if (!root) throw new Error("Missing probe root")
await createTranslations()
createRoot(root).render(<App />)
