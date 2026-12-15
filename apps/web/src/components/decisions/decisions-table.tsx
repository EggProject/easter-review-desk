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
import { waitingLabel } from "@/lib/review-logic"
import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { outcomeLabel } from "@/components/review/review-decision"

type OpenDecision = (decisionId: string, opener: HTMLButtonElement) => void

function DecisionRow({
  decision,
  now,
  onOpen,
}: {
  decision: Decision
  now: string
  onOpen: OpenDecision
}) {
  const opener = useRef<HTMLButtonElement>(null)
  return (
    <TableRow
      className="cursor-pointer"
      onClick={() => {
        if (opener.current) onOpen(decision.id, opener.current)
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
      <TableCell>{decision.sessionId}</TableCell>
      <TableCell>{waitingLabel(decision.at, now)}</TableCell>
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
  now,
  onOpen,
}: {
  rows: readonly Decision[]
  now: string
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
      <div className="w-max min-w-full">
        <Table>
          <DecisionsHeader />
          <TableBody>
            {rows.map((decision) => (
              <DecisionRow
                key={decision.id}
                decision={decision}
                now={now}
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
