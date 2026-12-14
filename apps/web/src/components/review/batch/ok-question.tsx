import type { Frame } from "@easter-review-desk-mcp/contract/domain/media"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { markersOfFrame, type BatchReview } from "@/lib/batch-view"

export function okQuestion(review: BatchReview, frame: Frame) {
  const marks = markersOfFrame(review, frame.id).filter(
    (mark) => mark.author === "user"
  ).length
  const parts = [
    ...(frame.note ? ["megjegyzését"] : []),
    ...(marks ? [`${String(marks)} jelölését`] : []),
  ]
  return parts.length ? `Törlöd a kép ${parts.join(" és ")}?` : undefined
}

export function OkQuestion({
  open,
  question,
  pending,
  focusAfter,
  onClose,
  onConfirm,
}: {
  open: boolean
  question: string
  pending: boolean
  focusAfter: () => void
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose()
      }}
      onOpenChangeComplete={(next) => {
        if (!next) focusAfter()
      }}
    >
      <AlertDialogContent finalFocus={false}>
        <AlertDialogHeader>
          <AlertDialogTitle>{question}</AlertDialogTitle>
          <AlertDialogDescription>
            A kép „Rendben” jelzést kap. Az agent jelölései megmaradnak.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Mégse</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={onConfirm}>
            Törlöm
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
