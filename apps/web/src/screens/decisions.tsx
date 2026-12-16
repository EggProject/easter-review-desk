import { useEffect, useRef, useState } from "react"
import { DecisionSheet } from "@/components/decisions/decision-sheet"
import { DecisionsTable } from "@/components/decisions/decisions-table"
import {
  DecisionsToolbar,
  type DecisionsFilter,
} from "@/components/decisions/decisions-toolbar"
import { readDecisionDetail, searchDecisions } from "@/components/decisions/decision-reads"
import { toast } from "@/components/ui/toast"
import { useDesk } from "@/lib/desk-context"
import { normalizeText } from "@/lib/review-logic"

type Detail = Awaited<ReturnType<typeof readDecisionDetail>>

function reportError(error: unknown, signal: AbortSignal) {
  if (!signal.aborted) {
    toast.add({ type: "error", title: error instanceof Error ? error.message : String(error) })
  }
}

export function DecisionsScreen({
  onOpenReview,
}: {
  onOpenReview: (reviewId: string, decisionId: string) => void
}) {
  const { state } = useDesk()
  const [filter, setFilter] = useState<DecisionsFilter>({ query: "", issue: "all", outcome: "all" })
  const [busy, setBusy] = useState(true)
  const [results, setResults] = useState<readonly string[]>()
  const [selection, setSelection] = useState<{
    detail: Detail
    opener: HTMLButtonElement
    open: boolean
  }>()
  const pendingDetail = useRef<AbortController>(null)

  useEffect(() => {
    const { query, issue, outcome } = filter
    const controller = new AbortController()
    setBusy(true)
    void searchDecisions({
      text: query,
      ...(issue === "all" ? {} : { issue }),
      ...(outcome === "all" ? {} : { outcome }),
    }, controller.signal).then((matches) => {
      if (controller.signal.aborted) return
      const term = normalizeText(query)
      // The shared query also searches page names. The decision log searches its four fields.
      const ids = matches.filter(({ id, reviewTitle, optionLabel, note }) =>
        [id, reviewTitle, optionLabel, note].some((value) => normalizeText(value).includes(term))
      ).map(({ id }) => id)
      setResults(ids)
    }).catch((error: unknown) => {
      reportError(error, controller.signal)
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false)
    })
    return () => { controller.abort() }
  }, [filter, state.decisions])

  useEffect(() => () => pendingDetail.current?.abort(), [])

  function openDecision(id: string, opener: HTMLButtonElement) {
    pendingDetail.current?.abort()
    const controller = new AbortController()
    pendingDetail.current = controller
    void readDecisionDetail(id, controller.signal).then((detail) => {
      if (!controller.signal.aborted) setSelection({ detail, opener, open: true })
    }).catch((error: unknown) => { reportError(error, controller.signal) })
  }

  const decisions = new Map(state.decisions.map((decision) => [decision.id, decision]))
  const rows = results?.flatMap((id) => {
    const decision = decisions.get(id)
    return decision ? [decision] : []
  })
  const issues = new Map(state.decisions.map(({ issueKey }) => [issueKey, issueKey]))
  for (const { key, title } of state.issues) issues.set(key, title ? `${key} · ${title}` : key)

  return (
    <section aria-label="Döntések" className="flex min-w-0 flex-col gap-4 p-4">
      <DecisionsToolbar
        filter={filter}
        issues={Array.from(issues, ([value, label]) => ({ value, label }))}
        onChange={(patch) => {
          pendingDetail.current?.abort()
          setFilter((current) => ({ ...current, ...patch }))
        }}
      />
      <div aria-busy={busy}>
        {rows && <DecisionsTable rows={rows} now={state.now} onOpen={openDecision} />}
      </div>
      {selection && (
        <DecisionSheet
          {...selection}
          onClose={() => { setSelection((current) => current && { ...current, open: false }) }}
          onOpenReview={onOpenReview}
        />
      )}
    </section>
  )
}
