import { Account } from "./account"
import { SignOut } from "../lib/sign-out"
import { use } from "react"
import { useLeaveGuard } from "@/components/review/leave-guard"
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
  const onSignOut = use(SignOut)
  const { openScreen, leave } = useLeaveGuard()
  const screen = state.screen
  const title =
    screen.name === "review"
      ? (state.reviews.find((review) => review.id === screen.reviewId)?.title ??
        screen.reviewId)
      : ""
  return (
    <header className="flex h-14 items-center gap-3 px-4">
      <SidebarTrigger aria-label="Oldalsáv nyitása és zárása" />
      <Separator
        orientation="vertical"
        className="h-4 data-vertical:self-center"
      />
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
      <Button variant="outline" className="ml-auto" onClick={onSearch}>
        Keresés{" "}
        <Kbd data-icon="inline-end" className="translate-x-0.5">
          ⌘K
        </Kbd>
      </Button>
    <Account onSignOut={() => leave(onSignOut, "screen")} />
    </header>
  )
}
