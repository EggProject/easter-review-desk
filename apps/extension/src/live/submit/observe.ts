import { config } from "../../config/settings.ts"
import { watchDeskChoices, type DeskChoices } from "./snapshot.ts"

export function observeDeskChoices(callbacks: {
  onChoices: (choices: DeskChoices) => void
  onError: (message: string) => void
  onReset: () => void
}) {
  let controller = new AbortController()
  let activeKey: string | undefined

  function connect() {
    const { signal } = controller
    void watchDeskChoices(chrome.storage[config.storageArea], {
      ...callbacks,
      onKeySlot(slot) {
        if (!signal.aborted) activeKey = slot
      },
    }, signal)
  }

  function changed(changes: Record<string, chrome.storage.StorageChange>, area: string) {
    if (area !== config.storageArea) return
    if (!(config.addressKey in changes) && !(activeKey && activeKey in changes)) return
    controller.abort()
    callbacks.onReset()
    activeKey = undefined
    controller = new AbortController()
    connect()
  }

  chrome.storage.onChanged.addListener(changed)
  connect()
  return () => {
    chrome.storage.onChanged.removeListener(changed)
    controller.abort()
  }
}
