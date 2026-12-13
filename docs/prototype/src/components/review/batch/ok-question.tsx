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

/** Asked before a picture with a note or marks of the person is marked as fine, because that deletes them. */
export function OkQuestion({
  open,
  question,
  focusAfter,
  onClose,
  onConfirm,
}: {
  open: boolean
  question: string
  focusAfter(): HTMLElement | null
  onClose(): void
  onConfirm(): void
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      onOpenChangeComplete={(next) => {
        if (!next) focusAfter()?.focus()
      }}
    >
      {/* The editor is a container outside the tab order. Given as the final focus, the dialog focuses the first button inside it, and there the arrow keys no longer step to the next picture. */}
      <AlertDialogContent finalFocus={false}>
        <AlertDialogHeader>
          <AlertDialogTitle>{question}</AlertDialogTitle>
          <AlertDialogDescription>
            A kép „Rendben” jelzést kap. Az agent jelölései megmaradnak.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Mégse</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Törlöm</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
