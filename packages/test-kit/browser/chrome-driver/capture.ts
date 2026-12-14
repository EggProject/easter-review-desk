import type { Page } from "@playwright/test"

export interface SamplePoint {
  readonly point: string
  readonly x: number
  readonly y: number
}

export interface SampleColour {
  readonly point: string
  readonly colour: string
}

export interface CaptureReply {
  readonly answer: "captured"
  readonly id: string
  readonly isPng: boolean
  readonly colours: readonly SampleColour[]
}

interface CaptureAnswer {
  readonly reviewDesk: "captured"
  readonly id: string
  readonly dataUrl: string
}

export async function captureVisibleTab(
  page: Page,
  requestId: string,
  points: readonly SamplePoint[],
): Promise<CaptureReply> {
  return page.evaluate(
    async (request: { id: string; points: readonly SamplePoint[] }): Promise<CaptureReply> => {
      const answer = new Promise<CaptureAnswer>((resolve, reject) => {
        function finish(settle: () => void): void {
          clearTimeout(timer)
          window.removeEventListener("message", onMessage)
          settle()
        }
        function onMessage(event: MessageEvent<unknown>): void {
          const data = event.data
          if (typeof data !== "object" || data === null) return
          if (!("reviewDesk" in data)) return
          if (!("id" in data) || typeof data.id !== "string") return
          const id = data.id
          if (data.reviewDesk === "capture-failed") {
            if (!("error" in data) || typeof data.error !== "string") return
            const error = data.error
            finish(() => {
              reject(new Error(error))
            })
            return
          }
          if (data.reviewDesk !== "captured") return
          if (!("dataUrl" in data) || typeof data.dataUrl !== "string") return
          const dataUrl = data.dataUrl
          finish(() => {
            resolve({ reviewDesk: "captured", id, dataUrl })
          })
        }
        const timer = setTimeout(() => {
          finish(() => {
            reject(new Error("no capture answer within 10 seconds"))
          })
        }, 10_000)
        window.addEventListener("message", onMessage)
      })
      window.postMessage({ reviewDesk: "capture", id: request.id }, window.location.origin)
      const reply = await answer
      const image = new Image()
      await new Promise<void>((resolve, reject) => {
        image.addEventListener("load", () => {
          resolve()
        })
        image.addEventListener("error", () => {
          reject(new Error("the capture is not a decodable image"))
        })
        image.src = reply.dataUrl
      })
      const canvas = document.createElement("canvas")
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const drawing = canvas.getContext("2d")
      if (drawing === null) throw new Error("the page has no 2d canvas")
      drawing.drawImage(image, 0, 0)
      const colours = request.points.map((point) => {
        const hex = Array.from(drawing.getImageData(point.x, point.y, 1, 1).data.slice(0, 3))
          .map((value) => value.toString(16).padStart(2, "0"))
          .join("")
        return { point: point.point, colour: `#${hex}` }
      })
      return {
        answer: reply.reviewDesk,
        id: reply.id,
        isPng: reply.dataUrl.startsWith("data:image/png;base64,"),
        colours,
      }
    },
    { id: requestId, points },
  )
}
