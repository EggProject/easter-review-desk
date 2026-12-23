import { Option } from "effect"
import { decodeCaptureReply, type CaptureRequest } from "./messages.ts"

export async function requestPicture(tabId: number): Promise<string | undefined> {
  const id = crypto.randomUUID()
  let reply: unknown
  try {
    const request: CaptureRequest = { live: "capture", id, tabId }
    reply = await chrome.runtime.sendMessage(request)
  } catch {
    return undefined
  }
  const answer = Option.getOrUndefined(decodeCaptureReply(reply))
  return answer?.live === "captured" && answer.id === id ? answer.dataUrl : undefined
}
