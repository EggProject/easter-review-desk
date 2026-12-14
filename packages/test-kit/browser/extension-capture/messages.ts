import type { Frame, Page } from "@playwright/test"

export async function request(target: Page | Frame, kind: "hello" | "capture", id: string): Promise<unknown> {
  return target.evaluate(({ kind, id }) => new Promise<unknown>((resolve, reject) => {
    const timer = setTimeout(() => {
      window.removeEventListener("message", receive)
      reject(new Error(`No reply for ${kind} ${id} at ${location.href}`))
    }, 10000)
    function receive(event: MessageEvent<unknown>) {
      const data = event.data
      if (typeof data !== "object" || data === null || !("id" in data) || data.id !== id || !("reviewDesk" in data)) return
      if (data.reviewDesk === "hello" || data.reviewDesk === "capture") return
      clearTimeout(timer)
      window.removeEventListener("message", receive)
      resolve(data)
    }
    window.addEventListener("message", receive)
    window.postMessage({ reviewDesk: kind, id }, window.origin === "null" ? "*" : window.origin)
  }), { kind, id })
}
