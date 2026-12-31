import { useTranslation } from "@easter-review-desk/i18n/react"
import { Account } from "@/components/account"
import { useOptionalLeaveGuard } from "@easter-review-desk/review-state/components/review/leave-guard"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import type { ReactNode } from "react"
import type { Screen } from "@easter-review-desk/review-state/lib/types"

export function AppHeader({ children }: { children?: ReactNode }) {
  const { t } = useTranslation("web")
  const { state, openScreen: deskOpenScreen } = useDesk()
  const leaveGuard = useOptionalLeaveGuard()
  const openScreen = leaveGuard
    ? (screen: Screen, before?: () => void) => {
        leaveGuard.openScreen(screen, before)
      }
    : deskOpenScreen
  const screen = state.screen
  const screenTitles = {
    inbox: t("navigation.inbox"),
    decisions: t("navigation.decisions"),
    submissions: t("navigation.submissions"),
  }
  let title: string | undefined
  if (screen.name === "review") {
    title = screen.decisionId === undefined
      ? state.reviews.find((review) => review.id === screen.reviewId)?.title
      : state.decisions.find((decision) =>
          decision.id === screen.decisionId && decision.reviewId === screen.reviewId
        )?.reviewTitle
  }
  return (
    <header className="flex h-14 items-center gap-3 px-4">
      <SidebarTrigger aria-label={t("navigation.toggleSidebar")} />
      <Separator
        orientation="vertical"
        className="h-4 data-vertical:self-center"
      />
      <Breadcrumb aria-label={t("navigation.breadcrumb")}>
        <BreadcrumbList>
          {screen.name === "review" ? (
            <>
              <BreadcrumbItem>
                <BreadcrumbLink
                  render={
                    <button
                      type="button"
                      onClick={() => {
                        openScreen({ name: "inbox" })
                      }}
                    />
                  }
                >
                  {t("navigation.inbox")}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{title ?? screen.reviewId}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          ) : (
            <BreadcrumbItem>
              <BreadcrumbPage>{screenTitles[screen.name]}</BreadcrumbPage>
            </BreadcrumbItem>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      {children}
      <Account onSignOut={(action) => {
        if (leaveGuard) leaveGuard.leave(action, "screen")
        else action()
      }} />
    </header>
  )
}
