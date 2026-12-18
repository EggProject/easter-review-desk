import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import type { DecisionDetail } from "@easter-review-desk-mcp/contract/http/queries/shapes"
import { outcomeLabel } from "@/components/review/review-decision"
import { decisionThumbnail } from "./decision-thumbnail"
import { ArchivedThumbnail } from "./archived-thumbnail"

type Detail = typeof DecisionDetail.Type

function DecisionDetails({ decision, round }: Detail) {
  const shot = decisionThumbnail(round)

  return (
    <ScrollArea className="min-h-0">
      <ScrollAreaPrimitive.Content
        className="flex flex-col gap-3 px-4"
        style={{ minWidth: "auto" }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{outcomeLabel(decision.outcome)}</Badge>
          <span>{decision.optionLabel}</span>
        </div>
        {decision.note && (
          <p className="break-words whitespace-pre-wrap">{decision.note}</p>
        )}
        <div className="flex flex-col gap-1">
          <h2>{decision.reviewTitle}</h2>
          <p>{round.question}</p>
        </div>
        {shot && <ArchivedThumbnail shot={shot} />}
      </ScrollAreaPrimitive.Content>
    </ScrollArea>
  )
}

export function DecisionSheet({
  detail,
  opener,
  open,
  onClose,
  onOpenReview,
}: {
  detail: Detail
  opener: HTMLButtonElement
  open: boolean
  onClose: () => void
  onOpenReview: (reviewId: string, decisionId: string) => void
}) {
  const { decision } = detail

  return (
    <Sheet
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent showCloseButton={false} finalFocus={() => opener}>
        <SheetHeader className="pr-12">
          <SheetTitle>Döntés részletei</SheetTitle>
          <SheetDescription>
            <code>{decision.id}</code>
          </SheetDescription>
        </SheetHeader>
        <SheetClose
          aria-label="Bezárás"
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute top-3 right-3"
            />
          }
        >
          <X data-icon="inline-end" />
        </SheetClose>
        <DecisionDetails {...detail} />
        <SheetFooter>
          <Button onClick={() => { onOpenReview(decision.reviewId, decision.id) }}>
            Tétel megnyitása
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
