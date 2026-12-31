import { decodeLiveEvent } from "../snapshot-stream.ts"
import type { DeskEvent } from "../types.ts"
import { shareDeskStream } from "./desk-share.ts"
import { deskStream } from "./desk-stream.ts"

const reconnectListeners = new Set<() => void>()

export function subscribeReconnectSnapshots(listener: () => void): () => void {
  reconnectListeners.add(listener)
  return () => {
    reconnectListeners.delete(listener)
  }
}

export function subscribeDesk(onEvent: (event: DeskEvent, reconnected: boolean) => void): () => void {
  let hasReceivedSnapshot = false
  let wasHidden = false
  let share: ReturnType<typeof shareDeskStream> | undefined

  function apply(event: DeskEvent, lost: boolean) {
    const snapshot = event.kind === "snapshot"
    const reconnected = snapshot && hasReceivedSnapshot && (lost || wasHidden)
    if (snapshot) {
      hasReceivedSnapshot = true
      wasHidden = false
    }
    onEvent(event, reconnected)
    if (reconnected) {
      reconnectListeners.forEach((listener) => {
        listener()
      })
    }
  }

  const stream = deskStream((delivery) => {
    share?.publish(delivery)
    apply(delivery.event, delivery.kind === "snapshot" && delivery.lost)
  }, () => { share?.reportLoss() })

  // A page that is no secure context has no Web Locks. There every tab keeps a stream of its own.
  const canShare = "locks" in navigator
  function start() {
    if (!canShare) {
      stream.lead()
      return
    }
    share = shareDeskStream(stream, (data, lost) => {
      apply(decodeLiveEvent(data), lost)
    })
  }

  // A page kept for the back button must not hold the lock the other tabs wait for.
  function hide() {
    wasHidden = true
    share?.leave()
    share = undefined
  }
  function show({ persisted }: PageTransitionEvent) {
    if (persisted && !share) start()
  }

  const disconnect = () => { stream.disconnect() }
  const connect = () => { stream.connect() }
  window.addEventListener("offline", disconnect)
  window.addEventListener("online", connect)
  if (canShare) {
    window.addEventListener("pagehide", hide)
    window.addEventListener("pageshow", show)
  }
  start()
  return () => {
    window.removeEventListener("offline", disconnect)
    window.removeEventListener("online", connect)
    window.removeEventListener("pagehide", hide)
    window.removeEventListener("pageshow", show)
    if (share) share.leave()
    else stream.close()
    share = undefined
  }
}
