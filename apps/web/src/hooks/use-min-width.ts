import { useCallback, useSyncExternalStore } from "react"
export function useMinWidth(px: number): boolean {
  const query = `(min-width: ${String(px)}px)`
  const subscribe = useCallback(
    (callback: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener("change", callback)
      return () => {
        media.removeEventListener("change", callback)
      }
    },
    [query]
  )
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  )
}
