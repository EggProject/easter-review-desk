import { createContext, useContext } from "react"

export const LowerPanelContext = createContext<HTMLElement | null | undefined>(
  undefined
)

export function useLowerPanel() {
  return useContext(LowerPanelContext)
}
