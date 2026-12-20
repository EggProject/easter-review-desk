const button = document.getElementById("capture")
const outcome = document.getElementById("outcome")
const pngPrefix = "data:image/png;base64,"
const pngSignature = "\x89PNG\r\n\x1a\n"

function waitForReply(id) {
  return new Promise((resolve) => {
    function receive(event) {
      const data = event.data
      if (event.source !== window || typeof data !== "object" || data === null || data.id !== id) return
      // The page receives its own request as a message event too.
      if (data.reviewDesk === "capture") return
      window.removeEventListener("message", receive)
      resolve(data)
    }
    window.addEventListener("message", receive)
  })
}

async function describeImage(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith(pngPrefix)) return null
  const bytes = atob(dataUrl.slice(pngPrefix.length))
  if (!bytes.startsWith(pngSignature)) return null
  const picture = new Image()
  picture.src = dataUrl
  await picture.decode()
  return { bytes: bytes.length, width: picture.naturalWidth, height: picture.naturalHeight }
}

button.addEventListener("click", async () => {
  const id = crypto.randomUUID()
  const reply = waitForReply(id)
  window.postMessage({ reviewDesk: "capture", id }, window.origin)
  const data = await reply
  const report = {
    id,
    reply: data.reviewDesk,
    image: await describeImage(data.dataUrl),
  }
  outcome.textContent = report.image === null ? `${report.reply}, no image` : `${report.reply}, PNG ${report.image.width}x${report.image.height}`
  await fetch("/report", { method: "POST", body: JSON.stringify(report) })
})
