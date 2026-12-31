import type { PanelMessage } from "@easter-review-desk/page-capture/panel-message"

export async function sendToTab(tabId: number, message: PanelMessage, documentId?: string): Promise<boolean> {
  try {
    if (documentId) return await chrome.tabs.sendMessage(tabId, message, { documentId }) === true
    return await chrome.tabs.sendMessage(tabId, message) === true
  } catch {
    return false
  }
}
