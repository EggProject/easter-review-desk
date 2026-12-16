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
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const sidebar = useSidebar().state
  return (
    <SidebarGroup>
      <SidebarGroupLabel>Munka</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={menuTooltip(sidebar, "Várakozók")}
              isActive={
                state.screen.name === "inbox" || state.screen.name === "review"
              }
              onClick={() => {
                openScreen({ name: "inbox" })
              }}
            >
              <Inbox />
              <span>Várakozók</span>
            </SidebarMenuButton>
            <SidebarMenuBadge>{waitingCount(state)}</SidebarMenuBadge>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={menuTooltip(sidebar, "Döntések")}
              isActive={state.screen.name === "decisions"}
              onClick={() => {
                openScreen({ name: "decisions" })
              }}
            >
              <CheckCircle />
              <span>Döntések</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={menuTooltip(sidebar, "Beküldések")}
              isActive={state.screen.name === "submissions"}
              onClick={() => {
                openScreen({ name: "submissions" })
              }}
            >
              <Send />
              <span>Beküldések</span>
            </SidebarMenuButton>
            {unassignedCount(state) > 0 && (
              <SidebarMenuBadge>{unassignedCount(state)}</SidebarMenuBadge>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
export function NavIssues() {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const { filter, setFilter } = useInboxFilter()
  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Issue-k</SidebarGroupLabel>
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
                {
                  state.reviews.filter(
                    (review) =>
                      review.issueKey === issue.key &&
                      review.status === "waiting-user"
                  ).length
                }
              </SidebarMenuBadge>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
