export const fixtureApp = (htmlOrigin: string) => `import { useEffect, useState } from "react"
import { AppShellProviders } from "@/components/app-providers"
import { ReviewHtmlScreen } from "@/screens/review-html"
import { ReviewFrame } from "@/components/review/review-frame"
import { VariantsViewer } from "@/components/review/variants/variants-viewer"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { feedback } from "@/lib/desk-feedback"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { decodeLiveEvent } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { Snapshot } from "@easter-review-desk/review-state/lib/types"

const htmlOrigin = ${JSON.stringify(htmlOrigin)}
export function FixtureRoot() {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("review")
    void fetch("/fixture/review/" + encodeURIComponent(id ?? "")).then(async (response) => {
      if (!response.ok) throw new Error(await response.text())
      const event = decodeLiveEvent('{"kind":"snapshot","state":{"reviews":[' + await response.text() +
        '],"decisions":[],"submissions":[],"sessions":[],"issues":[]}}')
      if (event.kind === "snapshot") setSnapshot(event.state)
    })
  }, [])
  const review = snapshot?.reviews[0]
  if (!snapshot || !review) return null
  const round = review.rounds.at(-1)?.n
  const entry = (path: string) => ({ path, url: new URL("/html/" + review.id + "/" + String(round) + "/" +
    path.split("/").map(encodeURIComponent).join("/"), htmlOrigin).href })
  const body = review.kind === "html" ? (
    <ReviewHtmlScreen review={review} htmlOrigin={htmlOrigin} entries={{
      a: entry(review.panes.length === 2 ? "old/index.html" : "index.html"),
      b: entry("new/index.html"),
    }} />
  ) : review.kind === "variants" ? (
    <ReviewFrame review={review} panel={<ReviewSidePanel review={review} />}>
      <VariantsViewer review={review} htmlOrigin={htmlOrigin}
        entries={Object.fromEntries(review.options.flatMap((option) => option.bundle
          ? [[option.id, entry(option.id + "/" + option.bundle.entry)]] : []))} />
    </ReviewFrame>
  ) : null
  const state = deskStateFromSnapshot(snapshot, initialScreenFromSearch(location.search, snapshot))
  return <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={state}><AppShellProviders><LeaveGuardProvider dialog={LeaveDialog}>{body}</LeaveGuardProvider></AppShellProviders></DeskProvider>
}
`
