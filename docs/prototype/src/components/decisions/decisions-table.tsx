import { useRef } from "react"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { useDesk } from "@/lib/desk-context"
import { outcomeLabel, waitingLabel } from "@/lib/review-logic"
import type { Decision } from "@/lib/types"

type OpenDecision = (decision: Decision, row: HTMLTableRowElement) => void

function DecisionRow({
  decision,
  onOpen,
  onFocusRow,
}: {
  decision: Decision
  onOpen: OpenDecision
  onFocusRow(row?: HTMLTableRowElement): void
}) {
  const { state } = useDesk()
  const sessionName =
    state.sessions.find((session) => session.id === decision.sessionId)?.name ??
    decision.sessionId
  return (
    <TableRow
      tabIndex={0}
      className="cursor-pointer"
      onClick={(event) => onOpen(decision, event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onOpen(decision, event.currentTarget)
        }
      }}
      onFocus={(event) => onFocusRow(event.currentTarget)}
      onBlur={() => onFocusRow()}
    >
      <TableCell>
        <code>{decision.id}</code>
      </TableCell>
      <TableCell>
        <div className="flex flex-col gap-1">
          <Badge variant="secondary">{outcomeLabel(decision.outcome)}</Badge>
          {decision.optionLabel}
        </div>
      </TableCell>
      <TableCell>{decision.reviewTitle}</TableCell>
      <TableCell>{decision.issueKey}</TableCell>
      <TableCell>{sessionName}</TableCell>
      <TableCell>{waitingLabel(decision.at, state.now)}</TableCell>
      <TableCell>
        <div className="max-w-56 truncate">
          {decision.note.split(/\r?\n/, 1)[0]}
        </div>
      </TableCell>
    </TableRow>
  )
}

function DecisionsHeader() {
  return (
    <TableHeader>
      <TableRow>
        {[
          "Azonosító",
          "Döntés",
          "Tétel",
          "Issue",
          "Session",
          "Mikor",
          "Megjegyzés",
        ].map((label) => (
          <TableHead key={label} scope="col">
            {label}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  )
}

export function DecisionsTable({
  rows,
  onOpen,
}: {
  rows: Decision[]
  onOpen: OpenDecision
}) {
  const focused = useRef<{ decision: Decision; row: HTMLTableRowElement }>(
    undefined
  )
  useScreenKeys({
    Enter: () => {
      const current = focused.current
      if (current?.row === document.activeElement)
        onOpen(current.decision, current.row)
    },
  })

  if (!rows.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Nincs a keresésnek megfelelő döntés</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )

  return (
    <Table>
      <DecisionsHeader />
      <TableBody>
        {rows.map((decision) => (
          <DecisionRow
            key={decision.id}
            decision={decision}
            onOpen={onOpen}
            onFocusRow={(row) => {
              focused.current = row ? { decision, row } : undefined
            }}
          />
        ))}
      </TableBody>
    </Table>
  )
}
