import { createContext, useContext, useState, type ReactNode } from "react"
import type { ReviewKind } from "@/lib/types"
export type InboxFilter = {
  query: string
  kinds: ReviewKind[]
  issueKey?: string
  sessionId?: string
  scope: "waiting-user" | "waiting-agent" | "all"
  groupBy: "issue" | "session" | "kind" | "none"
  order: "oldest" | "newest"
}
const initial: InboxFilter = {
  query: "",
  kinds: [],
  scope: "waiting-user",
  groupBy: "issue",
  order: "oldest",
}
const Context = createContext<{
  filter: InboxFilter
  setFilter: (patch: Partial<InboxFilter>) => void
  reset: () => void
} | null>(null)
export function InboxFilterProvider({ children }: { children: ReactNode }) {
  const [filter, update] = useState(initial)
  function setFilter(patch: Partial<InboxFilter>) {
    update((current) => ({ ...current, ...patch }))
  }
  function reset() {
    update(initial)
  }
  return (
    <Context.Provider value={{ filter, setFilter, reset }}>
      {children}
    </Context.Provider>
  )
}
export function useInboxFilter() {
  const context = useContext(Context)
  if (!context)
    throw new Error("useInboxFilter must be used within InboxFilterProvider")
  return context
}
