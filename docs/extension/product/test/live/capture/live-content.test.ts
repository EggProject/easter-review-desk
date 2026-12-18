import { expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { livePanelPort } from "../../../lib/live/capture/messages.ts"

const stop = vi.hoisted(() => vi.fn())
vi.mock("../../../lib/live/capture/overlay.ts", () => ({ createLiveOverlay: () => ({ stop }) }))

vi.mock("wxt/utils/define-content-script", () => ({
  defineContentScript: (script: { main(): void }) => { script.main() },
}))

it("stops marking only when the extension's live panel disconnects", async () => {
  const onDisconnect = { addListener: vi.fn<(stop: () => void) => void>() }
  type Port = { name: string; sender: { id: string }; onDisconnect: typeof onDisconnect }
  const addListener = vi.fn<(connect: (port: Port) => void) => void>()
  vi.stubGlobal("chrome", {
    runtime: { id: "desk", onConnect: { addListener }, onMessage: { addListener: vi.fn() } },
  })
  try {
    await import("../../../entrypoints/live-content.ts")
    const connect = addListener.mock.calls[0]?.[0]
    if (!connect) throw new Error("Missing port listener")
    connect({ name: "other", sender: { id: "desk" }, onDisconnect })
    connect({ name: livePanelPort, sender: { id: "other" }, onDisconnect })
    expect(onDisconnect.addListener).not.toHaveBeenCalled()
    connect({ name: livePanelPort, sender: { id: "desk" }, onDisconnect })
    expect(stop).not.toHaveBeenCalled()
    onDisconnect.addListener.mock.calls[0]?.[0]()
    expect(stop).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})
