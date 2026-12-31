import type { ExtensionSettings } from "@easter-review-desk/extension-sign-in/settings"
import { createContentHandler } from "@easter-review-desk/page-capture/content"

export function deskMessages(area: ExtensionSettings["storageArea"]) {
  const handle = createContentHandler(window, chrome.runtime, chrome.storage[area])
  return (event: MessageEvent<unknown>) => { void handle(event) }
}
