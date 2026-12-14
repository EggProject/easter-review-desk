const params = new URLSearchParams(window.location.search)
const picture = document.getElementById("picture")
const recording = document.getElementById("recording")
const pictureSize = document.getElementById("picture-size")
const recordingPosition = document.getElementById("recording-position")
const recordingState = document.getElementById("recording-state")
const frameCheck = document.getElementById("frame-check")

if (
  !(picture instanceof HTMLImageElement) ||
  !(recording instanceof HTMLVideoElement) ||
  !(pictureSize instanceof HTMLElement) ||
  !(recordingPosition instanceof HTMLElement) ||
  !(recordingState instanceof HTMLElement) ||
  !(frameCheck instanceof HTMLElement)
) {
  throw new Error("hiányzó mérőelem")
}

picture.src = `/api/media/${params.get("kep")}`
recording.src = `/api/media/${params.get("felvetel")}`

function loadReference(name) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`nem töltődött: ${name}`))
    image.src = `frames/${name}`
  })
}

const references = Promise.all([
  loadReference("frame-2s.png"),
  loadReference("frame-3s.png"),
  loadReference("frame-4s.png"),
])

function pixels(source) {
  const canvas = document.createElement("canvas")
  canvas.width = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth
  canvas.height = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight
  const context = canvas.getContext("2d")
  context.drawImage(source, 0, 0)
  return context.getImageData(0, 0, canvas.width, canvas.height).data
}

function psnr(actual, reference) {
  let sum = 0
  for (let i = 0; i < actual.length; i += 4) {
    for (const channel of [0, 1, 2]) {
      const difference = actual[i + channel] - reference[i + channel]
      sum += difference * difference
    }
  }
  const mse = sum / (actual.length / 4 * 3)
  return mse === 0 ? Infinity : 10 * Math.log10(255 * 255 / mse)
}

picture.addEventListener("load", () => {
  pictureSize.textContent = `${picture.naturalWidth} × ${picture.naturalHeight}`
})

recording.addEventListener("play", () => {
  recordingState.textContent = "lejátszás"
})

recording.addEventListener("pause", () => {
  recordingState.textContent = "megállítva"
})

function showPosition() {
  recordingPosition.textContent = String(Math.round(recording.currentTime * 100) / 100)
}

recording.addEventListener("timeupdate", showPosition)

document.getElementById("play").addEventListener("click", () => {
  void recording.play()
})

// the prototype pauses first and sets the position after, so the seek lands on a stopped player
document.getElementById("jump").addEventListener("click", () => {
  recording.pause()
  recording.currentTime = 3
})

recording.addEventListener("seeked", () => {
  showPosition()
  references.then(([at2, at3, at4]) => {
    const actual = pixels(recording)
    for (const [element, reference] of [
      [document.getElementById("psnr-2"), at2],
      [document.getElementById("psnr-3"), at3],
      [document.getElementById("psnr-4"), at4],
    ]) {
      if (!(element instanceof HTMLElement)) throw new Error("hiányzó egyezés elem")
      const value = psnr(actual, pixels(reference))
      element.dataset.psnr = String(value)
      element.textContent = value === Infinity ? "végtelen" : `${value.toFixed(2)} dB`
    }
    frameCheck.dataset.state = "done"
  }, (error) => {
    frameCheck.dataset.state = String(error)
  })
})
