import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { Inbox, CheckCircle, Send } from "lucide-react"
import { unassignedCount } from "@/lib/submission-view"
import { useLeaveGuard } from "@/components/review/leave-guard"
import { useDesk } from "@/lib/desk-context"
import { issueAfterClick, menuTooltip, waitingCount } from "@/lib/review-logic"
import { useInboxFilter } from "@/components/inbox-filter-context"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuBadge,
  useSidebar,
} from "@/components/ui/sidebar"
export function NavMain() {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const sidebar = useSidebar().state
  const unassigned = unassignedCount(state)
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t("navigation.work")}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={menuTooltip(sidebar, t("navigation.inbox"))}
              isActive={
                state.screen.name === "inbox" || state.screen.name === "review"
              }
              onClick={() => {
                openScreen({ name: "inbox" })
              }}
            >
              <Inbox />
              <span>{t("navigation.inbox")}</span>
            </SidebarMenuButton>
            <SidebarMenuBadge>{t("number", { value: waitingCount(state) })}</SidebarMenuBadge>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={menuTooltip(sidebar, t("navigation.decisions"))}
              isActive={state.screen.name === "decisions"}
              onClick={() => {
                openScreen({ name: "decisions" })
              }}
            >
              <CheckCircle />
              <span>{t("navigation.decisions")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={menuTooltip(sidebar, t("navigation.submissions"))}
              isActive={state.screen.name === "submissions"}
              onClick={() => {
                openScreen({ name: "submissions" })
              }}
            >
              <Send />
              <span>{t("navigation.submissions")}</span>
            </SidebarMenuButton>
            {unassigned > 0 && (
              <SidebarMenuBadge>{t("number", { value: unassigned })}</SidebarMenuBadge>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
export function NavIssues() {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const { filter, setFilter } = useInboxFilter()
  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>{t("navigation.issues")}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {state.issues.map((issue) => (
            <SidebarMenuItem key={issue.key}>
              <SidebarMenuButton
                className="pr-8"
                isActive={filter.issueKey === issue.key}
                onClick={() => {
                  openScreen({ name: "inbox" }, () => {
                    setFilter({
                      issueKey: issueAfterClick(
                        filter.issueKey,
                        issue.key,
                        state.screen.name === "inbox"
                      ),
                    })
                  })
                }}
              >
                <span className="truncate">
                  {issue.title ? `${issue.key} ${issue.title}` : issue.key}
                </span>
              </SidebarMenuButton>
              <SidebarMenuBadge>
                {t("number", {
                  value: state.reviews.filter(
                    (review) =>
                      review.issueKey === issue.key &&
                      review.status === "waiting-user"
                  ).length,
                })}
              </SidebarMenuBadge>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
