import { createContext, useContext, useState, type ReactNode } from "react"
import type { DeskState, Screen } from "./types"

const DeskContext = createContext<{
  state: DeskState
  openScreen: (screen: Screen, onOpen?: () => void) => void
} | null>(null)

export function DeskProvider({
  children,
  initialState,
}: {
  children: ReactNode
  initialState: DeskState
}) {
  const [state, setState] = useState(initialState)
  function openScreen(screen: Screen, onOpen?: () => void) {
    setState((current) => ({ ...current, screen }))
    onOpen?.()
  }
  return (
    <DeskContext.Provider value={{ state, openScreen }}>
      {children}
    </DeskContext.Provider>
  )
}

export function useDesk() {
  const context = useContext(DeskContext)
  if (!context) throw new Error("useDesk must be used within DeskProvider")
  return context
}
