import { useTranslation } from "@easter-review-desk/i18n/runtime"
import type { LeaveDialogProps } from "@easter-review-desk/review-state/components/review/leave-guard"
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

export function LeaveDialog({
  asking,
  close,
  closed,
  discard,
  opener,
}: LeaveDialogProps) {
  const { t } = useTranslation("web")
  return (
    <AlertDialog
      open={asking}
      onOpenChange={(open) => {
        if (!open) close()
      }}
      onOpenChangeComplete={(open) => {
        if (!open) closed()
      }}
    >
      <AlertDialogContent
        finalFocus={() =>
          opener.current?.isConnected ? opener.current : undefined
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{t("leave.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("leave.description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("leave.stay")}</AlertDialogCancel>
          <AlertDialogAction onClick={discard}>{t("leave.discard")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
