chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message === null || typeof message !== "object") return false
  if (message.reviewDesk !== "set-zoom") return false
  if (typeof message.factor !== "number" || !Number.isFinite(message.factor)) return false
  if (sender.tab === undefined) return false
  const tabId = sender.tab.id
  if (typeof tabId !== "number") return false
  chrome.tabs.setZoom(tabId, message.factor).then(
    () => sendResponse({ reviewDesk: "zoom-set", factor: message.factor }),
    (error) => sendResponse({ reviewDesk: "zoom-failed", factor: message.factor, error: String(error) }),
  )
  return true
})
