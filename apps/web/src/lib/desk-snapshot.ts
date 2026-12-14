import { DateTime } from "effect"
import { initialScreenFromSearch } from "./review-view"
import type { DeskState, Snapshot } from "./types"

export function deskStateFromSnapshot(
  snapshot: Snapshot,
  search: string,
  now = DateTime.formatIso(DateTime.nowUnsafe())
): DeskState {
  return { ...snapshot, screen: initialScreenFromSearch(search, snapshot), now }
}
