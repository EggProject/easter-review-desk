import { useLeaveGuard } from "@/components/review/leave-guard"
import { ShoppingBasket } from "lucide-react"
import { waitingCount } from "@/lib/review-logic"
import { Badge } from "@/components/ui/badge"
import { useDesk } from "@/lib/desk-context"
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
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import type { Screen } from "@/lib/types"

const screenTitles: Record<Exclude<Screen["name"], "review">, string> = {
  inbox: "Várakozók",
  decisions: "Döntések",
  submissions: "Beküldések",
}

export function AppHeader({ onSearch }: { onSearch: () => void }) {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const screen = state.screen
  const title =
    screen.name === "review"
      ? (state.reviews.find((review) => review.id === screen.reviewId)?.title ??
        screen.reviewId)
      : ""
  return (
    <header className="flex h-14 items-center gap-3 px-4">
      <SidebarTrigger aria-label="Oldalsáv nyitása és zárása" />
      <Separator orientation="vertical" className="h-4" />
      <Breadcrumb aria-label="Útvonal">
        <BreadcrumbList>
          {screen.name === "review" ? (
            <>
              <BreadcrumbItem>
                <BreadcrumbLink
                  render={
                    <button
                      type="button"
                      onClick={() => openScreen({ name: "inbox" })}
                    />
                  }
                >
                  Várakozók
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{title}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          ) : (
            <BreadcrumbItem>
              <BreadcrumbPage>{screenTitles[screen.name]}</BreadcrumbPage>
            </BreadcrumbItem>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ml-auto flex items-center gap-1">
        <span className="sr-only">Várakozók: </span>
        <ShoppingBasket aria-hidden="true" />
        <Badge>{waitingCount(state)}</Badge>
      </div>
      <Button variant="outline" onClick={onSearch}>
        Keresés <Kbd>⌘K</Kbd>
      </Button>
    </header>
  )
}
