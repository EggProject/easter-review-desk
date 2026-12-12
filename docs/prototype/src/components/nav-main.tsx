import { Inbox, CheckCircle } from "lucide-react"
import { useDesk } from "@/lib/desk-context"
import { issueAfterClick, waitingCount } from "@/lib/review-logic"
import { useInboxFilter } from "@/components/inbox-filter-context"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuBadge,
} from "@/components/ui/sidebar"
export function NavMain() {
  const { state, dispatch } = useDesk()
  return (
    <SidebarGroup>
      <SidebarGroupLabel>Munka</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={state.screen.name !== "decisions"}
              onClick={() =>
                dispatch({ type: "open-screen", screen: { name: "inbox" } })
              }
            >
              <Inbox />
              <span>Várakozók</span>
            </SidebarMenuButton>
            <SidebarMenuBadge>{waitingCount(state)}</SidebarMenuBadge>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={state.screen.name === "decisions"}
              onClick={() =>
                dispatch({ type: "open-screen", screen: { name: "decisions" } })
              }
            >
              <CheckCircle />
              <span>Döntések</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
export function NavIssues() {
  const { state, dispatch } = useDesk()
  const { filter, setFilter } = useInboxFilter()
  return (
    <SidebarGroup>
      <SidebarGroupLabel>Issue-k</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {state.issues.map((issue) => (
            <SidebarMenuItem key={issue.key}>
              <SidebarMenuButton
                className="pr-8"
                isActive={filter.issueKey === issue.key}
                onClick={() => {
                  setFilter({
                    issueKey: issueAfterClick(
                      filter.issueKey,
                      issue.key,
                      state.screen.name === "inbox"
                    ),
                  })
                  dispatch({ type: "open-screen", screen: { name: "inbox" } })
                }}
              >
                <span className="truncate">
                  {issue.key} {issue.title}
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
