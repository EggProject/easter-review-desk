import { createContext, useContext, type ReactNode } from "react"
import type { MarkColor, MarkShape } from "@easter-review-desk-mcp/contract/domain/mark"

export type MarkChange = {
  note: string
  color?: MarkColor
  shape?: MarkShape
}

export type MarkActions = {
  updateMark(reviewId: string, markerId: string, change: MarkChange): void
  deleteMark(reviewId: string, markerId: string): void
}

const MarkActionsContext = createContext<MarkActions | null>(null)

export function MarkActionsProvider({
  actions,
  children,
}: {
  actions: MarkActions
  children: ReactNode
}) {
  return (
    <MarkActionsContext.Provider value={actions}>
      {children}
    </MarkActionsContext.Provider>
  )
}

export function useMarkActions(): MarkActions {
  const actions = useContext(MarkActionsContext)
  if (!actions) throw new Error("MarkActionsProvider is missing")
  return actions
}
