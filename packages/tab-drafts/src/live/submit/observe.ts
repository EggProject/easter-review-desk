import { addressKey } from "@easter-review-desk/extension-sign-in/address-storage"
import type { DeskConnection } from "@easter-review-desk/extension-sign-in/extension-sign-in"
import type { followPreferences } from "@easter-review-desk/extension-sign-in/follow"
import { watchDeskChoices, type DeskCallbacks } from "./snapshot.ts"

export function observeDeskChoices(connection: DeskConnection, callbacks: Pick<DeskCallbacks, "onChoices" | "onError"> & {
  onReset?: () => void
  preferences?: ReturnType<typeof followPreferences>
}) {
  let controller = new AbortController()
  let activeCredential: string | undefined

  function connect() {
    const { signal } = controller
    void watchDeskChoices(connection, {
      ...callbacks,
      onPreferences() { void callbacks.preferences?.refresh() },
      onCredential(slot) {
        if (!signal.aborted) activeCredential = slot
      },
    }, signal)
  }

  const stop = connection.observe(slot => {
    void callbacks.preferences?.reset()
    if (slot !== addressKey && slot !== activeCredential) return
    controller.abort()
    callbacks.onReset?.()
    activeCredential = undefined
    controller = new AbortController()
    connect()
  })
  void callbacks.preferences?.refresh()
  connect()
  return () => {
    stop()
    callbacks.preferences?.dispose()
    controller.abort()
  }
}
