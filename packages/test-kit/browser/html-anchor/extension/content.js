window.addEventListener("message", (event) => {
  if (event.source !== window) return
  const request = event.data
  if (request === null || typeof request !== "object") return
  if (request.reviewDesk !== "set-zoom") return
  if (typeof request.factor !== "number") return
  chrome.runtime.sendMessage(request, (answer) => {
    window.postMessage(answer, event.origin)
  })
})
