import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Comment } from "@easter-review-desk/domain-schemas/review"
import { reduceDesk } from "./desk-reducer.ts"
import { deskStateFromSnapshot } from "./desk-snapshot.ts"
import { subscribeDesk } from "./remote/desk-events.ts"
import { deskWrites } from "./remote/desk-writes.ts"
import type { DeskState, Screen, Snapshot } from "./types.ts"

export interface DeskFeedback {
  reportError: (error: unknown) => void
  decisionFailed: (error: unknown) => void
  decisionSaved: (decision: Decision) => void
}

export interface DeskProviderProps {
  children: ReactNode
  feedback: DeskFeedback
  initialState?: DeskState
  initialScreen: (search: string, state: Snapshot) => Screen
}

const DeskContext = createContext<{
  state: DeskState
  writes: ReturnType<typeof deskWrites>
  feedback: DeskFeedback
  openScreen: (screen: Screen, onOpen?: () => void) => void
  applyDecision: (decision: Decision) => void
  addComment: (reviewId: string, comment: Comment) => void
} | null>(null)

export function DeskProvider({ children, feedback, initialScreen, initialState }: DeskProviderProps) {
  const writes = useMemo(() => deskWrites(feedback.reportError), [feedback])
  const [state, setState] = useState(initialState)
  useEffect(() => {
    const search = window.location.search
    return subscribeDesk((event, reconnected) => {
      const applyEvent = () => {
        setState((current) => current
          ? reduceDesk(current, event)
          : event.kind === "snapshot" ? deskStateFromSnapshot(event.state, initialScreen(search, event.state)) : current)
      }
      // The series controls must see the snapshot before their pending locks are released.
      if (reconnected) flushSync(applyEvent)
      else applyEvent()
    })
  }, [initialScreen])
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
  return createElement(DeskContext.Provider, {
    value: { state, writes, feedback, openScreen, applyDecision, addComment },
  }, children)
}

export function useDesk() {
  const context = useContext(DeskContext)
  if (!context) throw new Error("useDesk must be used within DeskProvider")
  return context
}
