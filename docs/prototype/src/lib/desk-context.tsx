import {
  createContext,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react"
import { deskReducer } from "./desk-reducer"
import { initialDeskState } from "./sample-data"
import { initialScreenFromSearch } from "./review-view"
import type { DeskAction, DeskState } from "./types"

const DeskContext = createContext<{
  state: DeskState
  dispatch: Dispatch<DeskAction>
} | null>(null)
export function DeskProvider({
  children,
  search = "",
}: {
  children: ReactNode
  search?: string
}) {
  const [state, dispatch] = useReducer(deskReducer, search, (value) => {
    const state = initialDeskState()
    return { ...state, screen: initialScreenFromSearch(value, state) }
  })
  return (
    <DeskContext.Provider value={{ state, dispatch }}>
      {children}
    </DeskContext.Provider>
  )
}
export function useDesk(): {
  state: DeskState
  dispatch: Dispatch<DeskAction>
} {
  const context = useContext(DeskContext)
  if (!context) throw new Error("useDesk must be used within DeskProvider")
  return context
}
