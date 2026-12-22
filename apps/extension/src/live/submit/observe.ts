import { config } from "../../config/settings.ts"
import type { followPreferences } from "../../preferences/follow.ts"
import { watchDeskChoices, type DeskCallbacks } from "./snapshot.ts"

export function observeDeskChoices(callbacks: Pick<DeskCallbacks, "onChoices" | "onError"> & {
  onReset?: () => void
  preferences?: ReturnType<typeof followPreferences>
}) {
  let controller = new AbortController()
  let activeKey: string | undefined

  function connect() {
    const { signal } = controller
    void watchDeskChoices(chrome.storage[config.storageArea], {
      onChoices: callbacks.onChoices,
      onError: callbacks.onError,
      onPreferences() { void callbacks.preferences?.refresh() },
      onKeySlot(slot) {
        if (!signal.aborted) activeKey = slot
      },
    }, signal)
  }

  function changed(changes: Record<string, chrome.storage.StorageChange>, area: string) {
    if (area !== config.storageArea) return
    if (config.addressKey in changes || Object.keys(changes).some(key => key.startsWith(config.apiKeyPrefix))) {
      void callbacks.preferences?.reset()
    }
    if (!(config.addressKey in changes) && !(activeKey && activeKey in changes)) return
    controller.abort()
    callbacks.onReset?.()
    activeKey = undefined
    controller = new AbortController()
    connect()
  }

  chrome.storage.onChanged.addListener(changed)
  void callbacks.preferences?.refresh()
  connect()
  return () => {
    chrome.storage.onChanged.removeListener(changed)
    callbacks.preferences?.dispose()
    controller.abort()
  }
}
