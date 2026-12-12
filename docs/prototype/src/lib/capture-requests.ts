import type { BridgeMessage } from "./capture-bridge"

export type CaptureAnswer = Exclude<BridgeMessage, { reviewDesk: "ready" }>
type Settle = (answer: CaptureAnswer | null) => void

export function createCaptureRequests() {
  const pending = new Map<
    string,
    { settle: Settle; timer: ReturnType<typeof setTimeout> }
  >()

  function register(id: string, settle: Settle) {
    const timer = setTimeout(() => {
      pending.delete(id)
      settle(null)
    }, 3000)
    pending.set(id, { settle, timer })
  }

  function receive(answer: CaptureAnswer) {
    const entry = pending.get(answer.id)
    if (!entry) return
    pending.delete(answer.id)
    clearTimeout(entry.timer)
    entry.settle(answer)
  }

  function clear() {
    for (const { timer } of pending.values()) clearTimeout(timer)
    pending.clear()
  }

  return { register, receive, clear }
}
