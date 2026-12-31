import { Option } from "effect"
import { decodeCaptureReply, type CaptureRequest } from "./messages.ts"

export async function requestPicture(tabId: number, send: (request: CaptureRequest) => Promise<unknown>): Promise<string | undefined> {
  const id = crypto.randomUUID()
  let reply: unknown
  try {
    const request: CaptureRequest = { live: "capture", id, tabId }
    reply = await send(request)
  } catch {
    return undefined
  }
  const answer = Option.getOrUndefined(decodeCaptureReply(reply))
  return answer?.live === "captured" && answer.id === id ? answer.dataUrl : undefined
}
