import { createContext, useContext } from "react"

export const MaximizedContext = createContext(false)

/** True while the viewer of the item fills the whole window. */
export function useMaximized() {
  return useContext(MaximizedContext)
}
