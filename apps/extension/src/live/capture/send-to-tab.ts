import type { PanelMessage } from "./panel-message.ts"

export async function sendToTab(tabId: number, message: PanelMessage) {
  try {
    await chrome.tabs.sendMessage(tabId, message)
  } catch {
    // The page closed between the mark and the answer; its picture stays in the panel.
  }
}
