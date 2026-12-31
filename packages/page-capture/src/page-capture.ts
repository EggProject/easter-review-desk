import { observeCaptureBridge, type CaptureBridgeState } from "./lib/capture-bridge.ts"
import { requestTabCapture } from "./lib/capture-requests.ts"

export type { CaptureBridgeState }

export function pageCapture(settings: { availabilityMs: number; requestMs: number }) {
  return {
    observe: (onChange: (state: CaptureBridgeState) => void) => observeCaptureBridge(settings.availabilityMs, onChange),
    request: () => requestTabCapture(settings.requestMs),
  }
}
