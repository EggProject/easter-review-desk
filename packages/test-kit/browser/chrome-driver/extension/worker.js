chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message === null || typeof message !== "object") return false
  if (message.reviewDesk !== "capture") return false
  if (sender.tab === undefined) return false
  chrome.tabs
    .captureVisibleTab(sender.tab.windowId, { format: "png" })
    .then((dataUrl) => sendResponse({ reviewDesk: "captured", id: message.id, dataUrl }))
  return true
})
