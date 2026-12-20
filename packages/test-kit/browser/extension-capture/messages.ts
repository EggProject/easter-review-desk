import type { Frame, Page } from "@playwright/test"

export async function request(target: Page | Frame, kind: "hello" | "capture", id: string): Promise<unknown> {
  return target.evaluate(({ kind, id }) => new Promise<unknown>((resolve) => {
    function receive(event: MessageEvent<unknown>) {
      const data = event.data
      if (typeof data !== "object" || data === null || !("id" in data) || data.id !== id || !("reviewDesk" in data)) return
      if (data.reviewDesk === "hello" || data.reviewDesk === "capture") return
      window.removeEventListener("message", receive)
      resolve(data)
    }
    window.addEventListener("message", receive)
    window.postMessage({ reviewDesk: kind, id }, window.origin === "null" ? "*" : window.origin)
  }), { kind, id })
}
