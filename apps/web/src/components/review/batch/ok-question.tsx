import { useTranslation } from "@easter-review-desk/i18n/runtime"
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

export function OkQuestion({
  open,
  comment,
  marks,
  pending,
  focusAfter,
  onClose,
  onConfirm,
}: {
  open: boolean
  comment: boolean
  marks: number
  pending: boolean
  focusAfter: () => void
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useTranslation("web")
  const question = !marks
    ? t("editors.batch.clearComment")
    : comment
      ? t("editors.batch.clearBoth", { count: marks })
      : t("editors.batch.clearMarks", { count: marks })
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
            {t("editors.batch.clearHint")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{t("editors.cancel")}</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={onConfirm}>
            {t("editors.batch.confirmDelete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
