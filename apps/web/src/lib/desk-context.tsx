import { createContext, startTransition, useContext, useEffect, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import type { Comment } from "@easter-review-desk-mcp/contract/domain/review"
import type { RedirectRequest } from "@easter-review-desk-mcp/contract/http/events/events"
import { reduceDesk } from "./desk-reducer"
import { deskStateFromSnapshot } from "./desk-snapshot"
import { subscribeDesk } from "./remote/desk-events"
import { deskWrites } from "./remote/desk-writes"
import type { DeskState, Screen } from "./types"

type Target = (typeof RedirectRequest.Type)["target"]

const DeskContext = createContext<{
  state: DeskState
  redirectTarget: Target | undefined
  answerRedirect: () => void
  writes: typeof deskWrites
  openScreen: (screen: Screen, onOpen?: () => void) => void
  applyDecision: (decision: Decision) => void
  addComment: (reviewId: string, comment: Comment) => void
} | null>(null)

export function DeskProvider({ children, initialState }: { children: ReactNode; initialState?: DeskState }) {
  const [state, setState] = useState(initialState)
  const [redirects, setRedirects] = useState<readonly Target[]>([])
  useEffect(() => {
    const search = window.location.search
    return subscribeDesk((event, reconnected) => {
      if (event.kind === "redirect") {
        setRedirects((current) => [...current, event.target])
        return
      }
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
    const navigate = () => { setState((current) => current && { ...current, screen }) }
    if (screen.name === "review") startTransition(navigate)
    else navigate()
    onOpen?.()
  }
  function answerRedirect() {
    setRedirects((current) => current.slice(1))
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
      value={{ state, redirectTarget: redirects[0], answerRedirect, writes: deskWrites, openScreen, applyDecision, addComment }}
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
