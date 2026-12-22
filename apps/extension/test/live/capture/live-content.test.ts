import { expect, it } from "@effect/vitest"
import { afterEach, vi } from "vitest"
import script from "@/entrypoints/live-content.ts"
import { livePanelPort } from "@/live/capture/panel-message.ts"

const overlay = vi.hoisted(() => ({
  stop: vi.fn(),
  setPicking: vi.fn(),
  accept: vi.fn(),
  setColor: vi.fn(),
  discard: vi.fn(),
}))
vi.mock("@/live/capture/overlay.ts", () => ({ createLiveOverlay: () => overlay }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function start() {
  const onDisconnect = { addListener: vi.fn<(stop: () => void) => void>() }
  type Port = { name: string; sender: { id: string }; onDisconnect: typeof onDisconnect }
  type Receive = (message: unknown, sender: { id: string; tab?: object }, respond: (ok: boolean) => void) => void
  const onConnect = { addListener: vi.fn<(connect: (port: Port) => void) => void>() }
  const onMessage = { addListener: vi.fn<(receive: Receive) => void>() }
  vi.stubGlobal("chrome", { runtime: { id: "desk", onConnect, onMessage } })
  script.main()
  const connect = onConnect.addListener.mock.calls[0]?.[0]
  const receive = onMessage.addListener.mock.calls[0]?.[0]
  if (!connect || !receive) throw new Error("Missing live content listener")
  return { connect, onDisconnect, receive }
}

it("stops marking only when the extension's live panel disconnects", () => {
  const { connect, onDisconnect } = start()
  connect({ name: "other", sender: { id: "desk" }, onDisconnect })
  connect({ name: livePanelPort, sender: { id: "other" }, onDisconnect })
  expect(onDisconnect.addListener).not.toHaveBeenCalled()
  connect({ name: livePanelPort, sender: { id: "desk" }, onDisconnect })
  expect(overlay.stop).not.toHaveBeenCalled()
  onDisconnect.addListener.mock.calls[0]?.[0]()
  expect(overlay.stop).toHaveBeenCalledOnce()
})

it("applies and acknowledges only valid commands from the extension panel", () => {
  const { receive } = start()
  const respond = vi.fn()
  const sender = { id: "desk" }
  const mode = { live: "mode", picking: false }
  receive(mode, { id: "other" }, respond)
  receive(mode, { ...sender, tab: {} }, respond)
  receive({ live: "mode", picking: 1 }, sender, respond)
  expect(overlay.setPicking).not.toHaveBeenCalled()
  expect(respond).not.toHaveBeenCalled()

  receive(mode, sender, respond)
  receive({ live: "accepted", id: "m1" }, sender, respond)
  receive({ live: "color", id: "m1", color: "green" }, sender, respond)
  receive({ live: "discarded", id: "m2" }, sender, respond)
  expect(overlay.setPicking).toHaveBeenCalledWith(false)
  expect(overlay.accept).toHaveBeenCalledWith("m1")
  expect(overlay.setColor).toHaveBeenCalledWith("m1", "green")
  expect(overlay.discard).toHaveBeenCalledWith("m2")
  expect(respond.mock.calls).toEqual([[true], [true], [true], [true]])
})
