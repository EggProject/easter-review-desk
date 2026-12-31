import { DateTime } from "effect"
import type { DeskState, Screen, Snapshot } from "./types.ts"

export function deskStateFromSnapshot(
  snapshot: Snapshot,
  screen: Screen,
  now = DateTime.formatIso(DateTime.nowUnsafe())
): DeskState {
  return { ...snapshot, screen, now }
}
