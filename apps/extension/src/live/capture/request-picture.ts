import { Effect, Option } from "effect"
import { decodeCaptureReply } from "./messages.ts"

export async function requestPicture(tabId: number): Promise<string | undefined> {
  const id = crypto.randomUUID()
  let reply: unknown
  try {
    reply = await chrome.runtime.sendMessage({ live: "capture", id, tabId })
  } catch {
    return undefined
  }
  const answer = Option.getOrUndefined(Effect.runSync(Effect.option(decodeCaptureReply(reply))))
  return answer?.live === "captured" && answer.id === id ? answer.dataUrl : undefined
}
