chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message === null || typeof message !== "object") return false
  if (message.reviewDesk !== "capture") return false
  if (typeof message.id !== "string") return false
  if (sender.tab === undefined) return false
  chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "png" }).then(
    (dataUrl) => sendResponse({ reviewDesk: "captured", id: message.id, dataUrl }),
    (error) => sendResponse({ reviewDesk: "capture-failed", id: message.id, error: String(error) }),
  )
  return true
})
