import { useState } from "react"
import { DecisionSheet } from "@/components/decisions/decision-sheet"
import { DecisionsTable } from "@/components/decisions/decisions-table"
import {
  DecisionsToolbar,
  type DecisionsFilter,
} from "@/components/decisions/decisions-toolbar"
import { useDesk } from "@/lib/desk-context"
import { filterDecisions } from "@/lib/review-logic"
import type { Decision } from "@/lib/types"

export function DecisionsScreen() {
  const { state } = useDesk()
  const [filter, setFilter] = useState<DecisionsFilter>({
    query: "",
    issue: "all",
    outcome: "all",
  })
  const [selection, setSelection] = useState<{
    decision: Decision
    opener: HTMLElement
    open: boolean
  }>()
  const rows = filterDecisions(state.decisions, {
    query: filter.query,
    issueKey: filter.issue === "all" ? undefined : filter.issue,
    outcome: filter.outcome === "all" ? undefined : filter.outcome,
  })

  return (
    <section aria-label="Döntések" className="flex min-w-0 flex-col gap-4 p-4">
      <DecisionsToolbar
        filter={filter}
        onChange={(patch) => setFilter((current) => ({ ...current, ...patch }))}
      />
      <DecisionsTable
        rows={rows}
        onOpen={(decision, opener) =>
          setSelection({ decision, opener, open: true })
        }
      />
      <DecisionSheet
        decision={selection?.decision}
        opener={selection?.opener}
        open={selection?.open ?? false}
        onClose={() =>
          setSelection((current) => current && { ...current, open: false })
        }
      />
    </section>
  )
}
