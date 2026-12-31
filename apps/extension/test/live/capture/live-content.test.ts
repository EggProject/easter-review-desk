import { expect, it } from "@effect/vitest"
import { afterEach, vi } from "vitest"
import script from "@/entrypoints/live-content.ts"
import type { LiveMark, PageMessage } from "@easter-review-desk/page-capture/messages"
import { createLiveOverlay } from "@easter-review-desk/page-capture/overlay"
import { livePanelPort } from "@easter-review-desk/page-capture/panel-message"

const overlay = vi.hoisted(() => ({
  restore: vi.fn(),
  stop: vi.fn(),
  setPicking: vi.fn(),
  accept: vi.fn(),
  setColor: vi.fn(),
  discard: vi.fn(() => true),
  remove: vi.fn(),
}))
vi.mock("@easter-review-desk/page-capture/overlay", () => ({ createLiveOverlay: vi.fn(() => overlay) }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function start() {
  type PageShow = (event: Pick<PageTransitionEvent, "isTrusted" | "persisted">) => void
  const addEventListener = vi.fn<(name: string, listener: PageShow) => void>()
  vi.stubGlobal("window", { addEventListener })
  const onDisconnect = { addListener: vi.fn<(stop: () => void) => void>() }
  type Port = { name: string; sender: { id: string; tab?: object }; onDisconnect: typeof onDisconnect }
  type Receive = (message: unknown, sender: { id: string; tab?: object }, respond: (ok: boolean) => void) => void
  const onConnect = { addListener: vi.fn<(connect: (port: Port) => void) => void>() }
  const onMessage = { addListener: vi.fn<(receive: Receive) => void>() }
  const sendMessage = vi.fn<(message: PageMessage) => Promise<unknown>>()
  vi.stubGlobal("chrome", { runtime: { id: "desk", onConnect, onMessage, sendMessage } })
  script.main()
  const show = addEventListener.mock.calls.find(([name]) => name === "pageshow")?.[1]
  const connect = onConnect.addListener.mock.calls[0]?.[0]
  const receive = onMessage.addListener.mock.calls[0]?.[0]
  const options = vi.mocked(createLiveOverlay).mock.lastCall?.[0]
  if (!show || !connect || !receive || !options) throw new Error("Missing live content listener")
  return { show, connect, onDisconnect, receive, options, sendMessage }
}

it("releases page input and requests fresh marks only on a browser history restore", () => {
  const { show, connect, onDisconnect, sendMessage } = start()
  connect({ name: livePanelPort, sender: { id: "desk" }, onDisconnect })
  show({ isTrusted: true, persisted: false })
  show({ isTrusted: false, persisted: true })
  expect(overlay.stop).not.toHaveBeenCalled()
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ live: "ready" })

  show({ isTrusted: true, persisted: true })
  expect(overlay.stop).toHaveBeenCalledOnce()
  expect(sendMessage.mock.calls).toEqual([[{ live: "ready" }], [{ live: "ready" }]])
  onDisconnect.addListener.mock.calls[0]?.[0]()
  expect(overlay.stop).toHaveBeenCalledOnce()
  connect({ name: livePanelPort, sender: { id: "desk" }, onDisconnect })
  onDisconnect.addListener.mock.calls[1]?.[0]()
  expect(overlay.stop).toHaveBeenCalledTimes(2)
})

it("stops marking only when the extension's live panel disconnects", () => {
  const { connect, onDisconnect } = start()
  connect({ name: "other", sender: { id: "desk" }, onDisconnect })
  connect({ name: livePanelPort, sender: { id: "other" }, onDisconnect })
  connect({ name: livePanelPort, sender: { id: "desk", tab: {} }, onDisconnect })
  expect(onDisconnect.addListener).not.toHaveBeenCalled()
  connect({ name: livePanelPort, sender: { id: "desk" }, onDisconnect })
  expect(overlay.stop).not.toHaveBeenCalled()
  onDisconnect.addListener.mock.calls[0]?.[0]()
  expect(overlay.stop).toHaveBeenCalledOnce()
})

it("keeps the active panel's marks when an older port disconnects", () => {
  const { connect, onDisconnect } = start()
  connect({ name: livePanelPort, sender: { id: "desk" }, onDisconnect })
  connect({ name: livePanelPort, sender: { id: "desk" }, onDisconnect })
  onDisconnect.addListener.mock.calls[0]?.[0]()
  expect(overlay.stop).not.toHaveBeenCalled()
  onDisconnect.addListener.mock.calls[1]?.[0]()
  expect(overlay.stop).toHaveBeenCalledOnce()
})

const mark: LiveMark = {
  fractions: { x: 0, y: 0, w: 1, h: 1 },
  id: "m1", kind: "element", selector: "#pay", text: "Pay", x: 0, y: 0, w: 1, h: 1,
}

it("reports marks and Escape to the panel without clearing acknowledged drafts", async () => {
  const { options, sendMessage } = start()
  const acknowledgement = Promise.resolve(true)
  sendMessage.mockReturnValue(acknowledgement)
  options.onMark(mark)
  options.onCancel()
  await acknowledgement
  expect(sendMessage.mock.calls).toEqual([[{ live: "ready" }], [{ live: "mark", mark }], [{ live: "cancelled" }]])
  expect(overlay.stop).not.toHaveBeenCalled()
  expect(overlay.discard).not.toHaveBeenCalled()
})

it("releases page input if the panel does not acknowledge the mark", async () => {
  const { options, sendMessage } = start()
  const missing = Promise.resolve(undefined)
  sendMessage.mockReturnValueOnce(missing)
  options.onMark(mark)
  await missing
  expect(overlay.discard).toHaveBeenCalledWith(mark.id)
  expect(overlay.setPicking).toHaveBeenCalledWith(false)
  const closed = Promise.reject(new Error("Panel closed"))
  sendMessage.mockReturnValueOnce(closed)
  options.onMark({ ...mark, id: "m2" })
  await Promise.allSettled([closed])
  expect(overlay.discard).toHaveBeenLastCalledWith("m2")
  expect(overlay.setPicking).toHaveBeenCalledTimes(2)
  expect(overlay.stop).not.toHaveBeenCalled()
})

it("ignores an unacknowledged mark that no longer belongs to the pending capture", async () => {
  const { options, sendMessage } = start()
  const missing = Promise.resolve(undefined)
  sendMessage.mockReturnValueOnce(missing)
  overlay.discard.mockReturnValueOnce(false)
  options.onMark(mark)
  await missing
  expect(overlay.discard).toHaveBeenCalledWith(mark.id)
  expect(overlay.setPicking).not.toHaveBeenCalled()
})

it("announces the new document and restores only validated marks from the panel", () => {
  const { receive, sendMessage } = start()
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ live: "ready" })
  const respond = vi.fn()
  const marks = [{ id: mark.id, selector: mark.selector, fractions: mark.fractions, color: "red" }]
  const message = { live: "restore", marks }
  receive(message, { id: "other" }, respond)
  receive(message, { id: "desk", tab: {} }, respond)
  receive({ live: "restore", marks: [mark] }, { id: "desk" }, respond)
  expect(overlay.restore).not.toHaveBeenCalled()
  expect(respond).not.toHaveBeenCalled()
  receive(message, { id: "desk" }, respond)
  expect(overlay.restore).toHaveBeenCalledExactlyOnceWith(marks)
  expect(respond).toHaveBeenCalledExactlyOnceWith(true)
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
  receive({ live: "remove", id: "m1" }, sender, respond)
  receive({ live: "clear" }, sender, respond)
  expect(overlay.setPicking).toHaveBeenCalledWith(false)
  expect(overlay.accept).toHaveBeenCalledWith("m1")
  expect(overlay.setColor).toHaveBeenCalledWith("m1", "green")
  expect(overlay.discard).toHaveBeenCalledWith("m2")
  expect(overlay.remove).toHaveBeenCalledWith("m1")
  expect(overlay.stop).toHaveBeenCalledOnce()
  expect(respond.mock.calls).toEqual([[true], [true], [true], [true], [true], [true]])
})
