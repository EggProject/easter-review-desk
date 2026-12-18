import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import type { Comment } from "@easter-review-desk-mcp/contract/domain/review"
import { reduceDesk } from "./desk-reducer"
import { deskStateFromSnapshot } from "./desk-snapshot"
import { subscribeDesk } from "./remote/desk-events"
import { deskWrites } from "./remote/desk-writes"
import type { DeskState, Screen } from "./types"

const DeskContext = createContext<{
  state: DeskState
  writes: typeof deskWrites
  openScreen: (screen: Screen, onOpen?: () => void) => void
  applyDecision: (decision: Decision) => void
  addComment: (reviewId: string, comment: Comment) => void
} | null>(null)

export function DeskProvider({ children, initialState }: { children: ReactNode; initialState?: DeskState }) {
  const [state, setState] = useState(initialState)
  useEffect(() => {
    const search = window.location.search
    return subscribeDesk((event, reconnected) => {
      const applyEvent = () => {
        setState((current) => current
          ? reduceDesk(current, event)
          : event.kind === "snapshot" ? deskStateFromSnapshot(event.state, search) : current)
      }
      // The series controls must see the snapshot before their pending locks are released.
      if (reconnected) flushSync(applyEvent)
      else applyEvent()
    })
  }, [])
  function openScreen(screen: Screen, onOpen?: () => void) {
    setState((current) => current && { ...current, screen })
    onOpen?.()
  }
  function applyDecision(decision: Decision) {
    setState((current) => current && reduceDesk(current, { kind: "decision", decision }))
  }
  function addComment(reviewId: string, comment: Comment) {
    setState((current) => current && reduceDesk(current, { kind: "comment", reviewId, comment }))
  }
  if (!state) return null
  return (
    <DeskContext.Provider
      value={{ state, writes: deskWrites, openScreen, applyDecision, addComment }}
    >
      {children}
    </DeskContext.Provider>
  )
}

export function useDesk() {
  const context = useContext(DeskContext)
  if (!context) throw new Error("useDesk must be used within DeskProvider")
  return context
}
