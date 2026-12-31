import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useRef } from "react"
import { DecisionLabel, FirstDecisionNote } from "./decision-text"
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
import { waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import type { Decision } from "@easter-review-desk/domain-schemas/decision"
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
  const { t } = useTranslation("web")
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
          aria-label={t("navigation.decision.details", { id: decision.id })}
        >
          <code>{decision.id}</code>
        </Button>
      </TableCell>
      <TableCell>
        <div className="flex flex-col gap-1">
          <Badge variant="secondary">{outcomeLabel(decision.outcome, t)}</Badge>
          <DecisionLabel decision={decision} />
        </div>
      </TableCell>
      <TableCell>{decision.reviewTitle}</TableCell>
      <TableCell>{decision.issueKey}</TableCell>
      <TableCell>{decision.sessionId}</TableCell>
      <TableCell>{waitingLabel(decision.at, now, t)}</TableCell>
      <TableCell>
        <div className="max-w-56 truncate">
          <FirstDecisionNote decision={decision} />
        </div>
      </TableCell>
    </TableRow>
  )
}

function DecisionsHeader() {
  const { t } = useTranslation("web")
  return (
    <TableHeader>
      <TableRow>
        {[
          t("navigation.decision.identifier"),
          t("navigation.decision.decision"),
          t("navigation.decision.item"),
          t("navigation.issue"),
          t("navigation.session"),
          t("navigation.decision.when"),
          t("navigation.decision.note"),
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
  const { t } = useTranslation("web")
  if (!rows.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("navigation.decision.empty")}</EmptyTitle>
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
