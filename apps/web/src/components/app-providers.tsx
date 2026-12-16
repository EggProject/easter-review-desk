import type { ReactNode } from "react"
import { InboxFilterProvider } from "@/components/inbox-filter-context"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <Toaster>
        <InboxFilterProvider>{children}</InboxFilterProvider>
      </Toaster>
    </TooltipProvider>
  )
}
