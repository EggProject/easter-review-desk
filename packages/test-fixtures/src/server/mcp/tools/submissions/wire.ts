import { createServer, type Server } from "node:http"
import { once } from "node:events"
import { config as kit } from "@easter-review-desk/browser-harness/config"

export async function withListener(use: (listener: Server, origin: string) => Promise<void>) {
  const listener = createServer()
  listener.listen(kit.fixtures.port, kit.fixtures.host)
  await once(listener, "listening")
  try {
    const bound = listener.address()
    if (!bound || typeof bound === "string") throw new Error("Missing HTTP address")
    const origin = "http://" + kit.fixtures.host + ":" + String(bound.port)
    await use(listener, origin)
  } finally {
    listener.close()
    await once(listener, "close")
  }
}
