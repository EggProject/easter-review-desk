import { useLeaveGuard } from "@/components/review/leave-guard"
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
import { useDesk } from "@/lib/desk-context"

const screenNames = { inbox: "Várakozók", decisions: "Döntések", submissions: "Beküldések" }

export function RedirectDialog() {
  const { redirectTarget, answerRedirect } = useDesk()
  const { asking, openScreen } = useLeaveGuard()
  const label = redirectTarget && ("review_id" in redirectTarget
    ? `${redirectTarget.title} (${redirectTarget.review_id})`
    : screenNames[redirectTarget.screen])
  function openTarget() {
    if (!redirectTarget) return
    answerRedirect()
    openScreen("review_id" in redirectTarget
      ? { name: "review", reviewId: redirectTarget.review_id }
      : { name: redirectTarget.screen })
  }
  return (
    <AlertDialog open={!asking && redirectTarget !== undefined} onOpenChange={(open) => {
      if (!open) answerRedirect()
    }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Átirányítási kérés érkezett</AlertDialogTitle>
          <AlertDialogDescription>Az agent ide irányítana: {label}.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Maradok</AlertDialogCancel>
          <AlertDialogAction onClick={openTarget}>Megnyitom</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
