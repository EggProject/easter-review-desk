import { errorText } from "@/lib/feedback"
import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useCallback, useEffect, useRef } from "react"
import { useOptionalLeaveGuard } from "@/components/review/leave-guard"
import { toast } from "@/components/ui/toast"
import { useDesk } from "@/lib/desk-context"
import { observeWaitingArrivals } from "@/lib/notifications/new-arrivals"
import { reportArrival } from "@/lib/notifications/report-arrival"
import { notifyArrival } from "@/lib/notifications/system-notification"
import type { Screen } from "@/lib/types"

function ArrivalTitle() {
  const { t } = useTranslation("web")
  return t("navigation.notifications.arrived")
}

function OpenAction() {
  const { t } = useTranslation("web")
  return t("navigation.open")
}

export function ArrivalNotifier() {
  const { state, openScreen: deskOpenScreen } = useDesk()
  const leaveGuard = useOptionalLeaveGuard()
  const seen = useRef<Set<string> | null>(null)
  const openReview = useCallback(
    (reviewId: string) => {
      const screen: Screen = { name: "review", reviewId }
      if (leaveGuard) leaveGuard.openScreen(screen)
      else deskOpenScreen(screen)
    },
    [deskOpenScreen, leaveGuard]
  )

  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(state.reviews.map(({ id }) => id))
      return
    }
    for (const review of observeWaitingArrivals(seen.current, state.reviews)) {
      const outcome = notifyArrival(review)
      reportArrival(outcome).catch((error: unknown) => {
        toast.add({
          type: "error",
          title: errorText(error),
        })
      })
      toast.add({
        title: <ArrivalTitle />,
        description: review.title,
        actionProps: {
          children: <OpenAction />,
          onClick: () => {
            openReview(review.id)
          },
        },
      })
    }
  }, [state.reviews, openReview])

  return null
}
