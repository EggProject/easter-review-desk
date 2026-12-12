import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useReducer,
  useRef,
  type Dispatch,
  type ReactNode,
} from "react"
import { deskReducer } from "./desk-reducer"
import { initialDeskState } from "./sample-data"
import { initialScreenFromSearch } from "./review-view"
import type { DeskAction, DeskState } from "./types"

type DeskContextValue = {
  state: DeskState
  dispatch: Dispatch<DeskAction>
  getState(): DeskState
}

const DeskContext = createContext<DeskContextValue | null>(null)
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
  const currentState = useRef(state)
  useLayoutEffect(() => {
    currentState.current = state
  }, [state])
  const getState = useCallback(() => currentState.current, [])
  return (
    <DeskContext.Provider value={{ state, dispatch, getState }}>
      {children}
    </DeskContext.Provider>
  )
}
export function useDesk(): DeskContextValue {
  const context = useContext(DeskContext)
  if (!context) throw new Error("useDesk must be used within DeskProvider")
  return context
}
