import { useRef } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useDesk } from "@/lib/desk-context"
import { outcomeLabel, waitingLabel } from "@/lib/review-logic"
import type { Decision } from "@/lib/types"

type OpenDecision = (decision: Decision, opener: HTMLElement) => void

function DecisionRow({
  decision,
  onOpen,
}: {
  decision: Decision
  onOpen: OpenDecision
}) {
  const { state } = useDesk()
  const sessionName =
    state.sessions.find((session) => session.id === decision.sessionId)?.name ??
    decision.sessionId
  const opener = useRef<HTMLButtonElement>(null)
  return (
    <TableRow
      className="cursor-pointer"
      onClick={() => {
        if (opener.current) onOpen(decision, opener.current)
      }}
    >
      <TableCell>
        <Button
          ref={opener}
          variant="link"
          size="sm"
          aria-label={`${decision.id} részletei`}
        >
          <code>{decision.id}</code>
        </Button>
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
  if (!rows.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Nincs a keresésnek megfelelő döntés</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )

  return (
    <ScrollArea>
      {/* w-max: the table gets its full width here, so the scroll area scrolls it, not the table's own container */}
      <div className="w-max min-w-full">
        <Table>
          <DecisionsHeader />
          <TableBody>
            {rows.map((decision) => (
              <DecisionRow
                key={decision.id}
                decision={decision}
                onOpen={onOpen}
              />
            ))}
          </TableBody>
        </Table>
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}
