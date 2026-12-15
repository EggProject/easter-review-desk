import { useEffect, useRef, useState } from "react"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"

export function useRefreshedMarkers(reviewId: string, incoming: readonly Marker[]) {
  const [markers, setMarkers] = useState(incoming)
  const refresh = useRef({
    version: 0,
    seen: new Map<string, number>(),
    retained: new Map<string, Marker>(),
  })

  useEffect(() => {
    const state = refresh.current
    state.version += 1
    for (const marker of incoming) {
      state.seen.set(marker.id, state.version)
      state.retained.delete(marker.id)
    }
    setMarkers(state.retained.size > 0 ? [...incoming, ...state.retained.values()] : incoming)
  }, [reviewId, incoming])

  function startSave() {
    return refresh.current.version
  }

  function acknowledge(saved: Marker, startedAt: number) {
    const { seen, retained } = refresh.current
    // Once a refresh carries the mark, a late answer could bring back a deleted mark.
    if ((seen.get(saved.id) ?? 0) > startedAt) return
    retained.set(saved.id, saved)
    setMarkers((current) =>
      current.some((marker) => marker.id === saved.id) ? current : [...current, saved]
    )
  }

  function forget(id: string) {
    refresh.current.retained.delete(id)
  }

  function replace(updated: Marker) {
    const { retained } = refresh.current
    if (retained.has(updated.id)) retained.set(updated.id, updated)
    setMarkers((current) => current.map((marker) => marker.id === updated.id ? updated : marker))
  }

  function remove(id: string) {
    forget(id)
    setMarkers((current) => current.filter((marker) => marker.id !== id))
  }

  return { markers, startSave, acknowledge, replace, remove }
}
