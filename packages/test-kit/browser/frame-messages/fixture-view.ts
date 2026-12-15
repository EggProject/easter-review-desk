export const fixtureView = (htmlOrigin: string) => `import { useCallback, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { DeskProvider } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ReviewHtmlScreen } from "@/screens/review-html"
import type { HtmlDraft } from "@/components/review/html/use-html-marks"
import type { DeskState } from "@/lib/types"

const htmlOrigin = ${JSON.stringify(htmlOrigin)}

declare global {
  interface Window {
    fixtureCommit?: () => void
  }
}

export function FixtureRoot() {
  const [decided, setDecided] = useState(false)
  useEffect(() => {
    const decide = () => setDecided(true)
    window.addEventListener("fixture-decide", decide)
    return () => window.removeEventListener("fixture-decide", decide)
  }, [])
  const [state, setState] = useState<DeskState>()
  const [observed, setObserved] = useState<{ commit: number; draft?: HtmlDraft }>({ commit: 0 })
  const latestDraft = useRef<HtmlDraft>(undefined)
  const reportDraft = useCallback((value: HtmlDraft | undefined) => {
    latestDraft.current = value
    setObserved((current) => ({ ...current, draft: value }))
  }, [])
  useEffect(() => {
    window.fixtureCommit = () => {
      flushSync(() => {
        setObserved((current) => ({ commit: current.commit + 1, draft: latestDraft.current }))
      })
    }
    return () => { delete window.fixtureCommit }
  }, [])
  useEffect(() => readInitialSnapshot((snapshot) => setState(deskStateFromSnapshot(snapshot, ""))), [])
  const review = state?.reviews[0]
  if (!state || review?.kind !== "html") return null
  const shared = location.search === "?shared"
  const displayed = shared ? {
    ...review,
    markers: review.markers.map((marker) => marker.sideId === "b"
      ? { ...marker, htmlPage: "old/index.html", width: 392 }
      : { ...marker, width: 391 }),
  } : decided ? { ...review, status: "decided" as const } : review
  const entry = (path: string) => ({
    path, url: new URL(\`/html/\${review.id}/1/\${path}\`, htmlOrigin).href,
  })
  return (
    <DeskProvider initialState={{ ...state, screen: { name: "review", reviewId: review.id } }}>
      <TooltipProvider>
        <Toaster>
          <LeaveGuardProvider>
            <ReviewHtmlScreen review={displayed} htmlOrigin={htmlOrigin}
              entries={{ a: entry("old/index.html"), b: entry(shared ? "old/index.html" : "new/index.html") }}
              onDraftChange={reportDraft} />
            <output hidden data-testid="received-draft" data-commit={observed.commit}>{JSON.stringify(observed.draft ?? null)}</output>
          </LeaveGuardProvider>
        </Toaster>
      </TooltipProvider>
    </DeskProvider>
  )
}
`
