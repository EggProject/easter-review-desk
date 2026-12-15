export const fixtureView = (htmlOrigin: string) => `import { useEffect, useState } from "react"
import { flushSync } from "react-dom"
import { DeskProvider } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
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
  const [state, setState] = useState<DeskState>()
  const [draft, setDraft] = useState<HtmlDraft>()
  const [commit, setCommit] = useState(0)
  useEffect(() => {
    window.fixtureCommit = () => {
      flushSync(() => { setCommit((value) => value + 1) })
    }
    return () => { delete window.fixtureCommit }
  }, [])
  useEffect(() => readInitialSnapshot((snapshot) => setState(deskStateFromSnapshot(snapshot, ""))), [])
  const review = state?.reviews[0]
  if (!state || review?.kind !== "html") return null
  const entry = (path: string) => ({
    path, url: new URL(\`/html/\${review.id}/1/\${path}\`, htmlOrigin).href,
  })
  return (
    <DeskProvider initialState={{ ...state, screen: { name: "review", reviewId: review.id } }}>
      <TooltipProvider>
        <LeaveGuardProvider>
          <ReviewHtmlScreen review={review} htmlOrigin={htmlOrigin}
            entries={{ a: entry("old/index.html"), b: entry("new/index.html") }}
            onDraftChange={setDraft} />
          <output hidden data-testid="received-draft" data-commit={commit}>{JSON.stringify(draft ?? null)}</output>
        </LeaveGuardProvider>
      </TooltipProvider>
    </DeskProvider>
  )
}
`
