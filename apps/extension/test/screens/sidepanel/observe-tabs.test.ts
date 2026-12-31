import { keyConnection } from "@/config/key.ts"
import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { afterEach, expect, it, vi } from "vitest"
import { config } from "@/config/settings.ts"
import type { CaptureRequest, LiveMark } from "@easter-review-desk/page-capture/messages"
import type { PanelMessage } from "@easter-review-desk/page-capture/panel-message"
import { observePanelTabs } from "@easter-review-desk/chrome-integration/observe-tabs"
import type { PanelSnapshot } from "@easter-review-desk/tab-drafts/tab-drafts"

afterEach(() => { vi.unstubAllGlobals() })

function event<Arguments extends unknown[]>() {
  const listeners = new Set<(...args: Arguments) => void>()
  return {
    addListener(listener: (...args: Arguments) => void) { listeners.add(listener) },
    removeListener(listener: (...args: Arguments) => void) { listeners.delete(listener) },
    emit(...args: Arguments) { for (const listener of listeners) listener(...args) },
    size: () => listeners.size,
  }
}

const first = { id: 1, windowId: 7, title: "Kosár", url: "https://shop.example/cart" }
const second = { ...first, id: 2 }
const protectedTab = { id: first.id, windowId: first.windowId, title: "" }
type BrowserTab = Pick<chrome.tabs.Tab, "windowId" | "url" | "title"> & { id: number }
const mark: LiveMark = {
  fractions: { x: 0, y: 0, w: 1, h: 1 },
  id: "counter", kind: "element", text: "Cart", selector: "#cart", x: 0, y: 0, w: 1, h: 1,
}
const dataUrl = "data:image/png;base64,iVBORw0KGgo="

async function openPanel() {
  let tab: BrowserTab = first
  const onActivated = event<[{ tabId: number; windowId: number }]>()
  const onRemoved = event<[number]>()
  const onUpdated = event<[number, chrome.tabs.OnUpdatedInfo, BrowserTab & { active: boolean }]>()
  const onMessage = event<[unknown, { id: string; tab?: BrowserTab }, (response: boolean) => void]>()
  const sendMessage = vi.fn<(tabId: number, message: PanelMessage) => Promise<boolean>>().mockResolvedValue(true)
  const capture = vi.fn(({ id }: CaptureRequest) => Promise.resolve({ live: "captured", id, dataUrl }))
  const ports: ReturnType<typeof port>[] = []
  function port() {
    return { disconnect: vi.fn(), onDisconnect: event<[]>() }
  }
  const connect = vi.fn(() => {
    const connection = port()
    ports.push(connection)
    return connection
  })
  const query = vi.fn(() => Promise.resolve([tab]))
  const reload = vi.fn(() => Promise.resolve())
  const decode = vi.fn(() => Promise.resolve())
  const fetchRequest = vi.fn<typeof fetch>()
  vi.stubGlobal("fetch", fetchRequest)
  const storage = { get: vi.fn(() => Promise.resolve({ [config.addressKey]: "https://desk.example" })) }
  vi.stubGlobal("chrome", {
    runtime: { id: "extension", onMessage, sendMessage: capture },
    tabs: { query, onUpdated, onActivated, onRemoved, sendMessage, connect, reload },
    storage: { [config.storageArea]: storage },
  })
  vi.stubGlobal("Image", class {
    naturalWidth = 12
    naturalHeight = 8
    decode = decode
  })

  let pending = Promise.withResolvers<PanelSnapshot>()
  let visible: PanelSnapshot | undefined
  const tabs = observePanelTabs(keyConnection(storage), config, snapshot => {
    visible = snapshot
    if (snapshot) pending.resolve(snapshot)
  })
  await pending.promise

  function current() {
    if (!visible) throw new Error("Missing panel snapshot")
    return visible
  }
  function changeTab(next: BrowserTab, trigger = () => { onActivated.emit({ tabId: next.id, windowId: next.windowId }) }) {
    tab = next
    pending = Promise.withResolvers<PanelSnapshot>()
    trigger()
    return pending.promise
  }
  function updateActiveTab(next: BrowserTab, change: chrome.tabs.OnUpdatedInfo) {
    return changeTab(next, () => { onUpdated.emit(next.id, change, { ...next, active: true }) })
  }
  function receive(message: unknown, sender: { id: string; tab: BrowserTab; frameId?: number; documentId?: string } = { id: "extension", tab }) {
    const respond = vi.fn()
    onMessage.emit(message, sender, respond)
    return respond
  }
  function nextCommand() {
    const sent = Promise.withResolvers<[number, PanelMessage]>()
    sendMessage.mockImplementationOnce((id, message) => {
      sent.resolve([id, message])
      return Promise.resolve(true)
    })
    return sent.promise
  }
  async function add(id: string) {
    const accepted = nextCommand()
    expect(receive({ live: "mark", mark: { ...mark, id } })).toHaveBeenCalledWith(true)
    expect(await accepted).toEqual([tab.id, { live: "accepted", id }])
  }

  return {
    ...tabs, current, changeTab, updateActiveTab, receive, add, nextCommand, ports, connect, sendMessage, capture, decode, reload, query, fetchRequest,
    onActivated, onRemoved, onUpdated, onMessage, storage,
  }
}

it("keeps the right pictures, notes, colours and targets on two tabs with the same URL until removal", async () => {
  const panel = await openPanel()
  try {
    const { actions } = panel.current()
    await actions.togglePicking()
    for (const id of ["one", "two", "three"]) {
      await panel.add(id)
      actions.changeNote(id, id)
    }
    actions.changeColor("three", "red")
    actions.remove("two")
    expect(panel.sendMessage).toHaveBeenLastCalledWith(1, { live: "remove", id: "two" })
    actions.setSession("session-1")
    actions.setIssue("SHOP-1")
    const firstPort = panel.ports[0]
    await panel.changeTab(second)
    expect(panel.current().marks).toEqual([])
    expect(panel.sendMessage).toHaveBeenLastCalledWith(1, { live: "mode", picking: false })
    expect(firstPort?.disconnect).not.toHaveBeenCalled()
    await panel.current().actions.togglePicking()
    await panel.add("one")
    panel.current().actions.setSession("session-2")
    await panel.changeTab(first)
    expect(panel.current()).toMatchObject({
      picking: false, issueKey: "SHOP-1", sessionId: "session-1",
      marks: [
        { mark: { id: "one" }, note: "one", dataUrl },
        { mark: { id: "three" }, note: "three", dataUrl, color: "red" },
      ],
    })
    await actions.togglePicking()
    expect(panel.connect).toHaveBeenCalledTimes(2)
    expect(panel.receive({ live: "cancelled" })).toHaveBeenCalledWith(true)
    expect(panel.current().picking).toBe(false)
    panel.resetTargets()
    expect(panel.current()).toMatchObject({ issueKey: "", sessionId: "" })
    await panel.changeTab(second)
    expect(panel.current()).toMatchObject({ sessionId: "", marks: [{ note: "" }] })
    panel.onRemoved.emit(first.id)
    expect(firstPort?.disconnect).toHaveBeenCalledOnce()
    await panel.changeTab(first)
    expect(panel.current().marks).toEqual([])
  } finally {
    panel.stop()
  }
  expect(panel.ports[1]?.disconnect).toHaveBeenCalledOnce()
  expect([panel.onActivated, panel.onRemoved, panel.onUpdated, panel.onMessage].map(listener => listener.size()))
    .toEqual([0, 0, 0, 0])
})

it("keeps a reload draft, then clears and disables it when Chrome hides the active tab URL", async () => {
  const panel = await openPanel()
  try {
    await panel.current().actions.togglePicking()
    await panel.add("one")
    panel.current().actions.changeNote("one", "Megjegyzés")
    for (const status of ["loading", "complete"] as const) {
      await panel.updateActiveTab(first, { status })
      expect(panel.current().marks).toMatchObject([{ note: "Megjegyzés", dataUrl }])
    }
    expect(panel.ports[0]?.disconnect).not.toHaveBeenCalled()
    await panel.updateActiveTab(protectedTab, { status: "loading" })
    expect(panel.ports[0]?.disconnect).toHaveBeenCalledOnce()
    expect(panel.current()).toMatchObject({ tab: { restricted: true, url: undefined }, marks: [], picking: false })
    await panel.current().actions.togglePicking()
    expect(panel.current().picking).toBe(false)
    await panel.updateActiveTab(first, { status: "complete" })
    expect(panel.current()).toMatchObject({ tab: { restricted: false, url: first.url }, marks: [], picking: false })
  } finally {
    panel.stop()
  }
})

it("forgets a hidden background URL without touching the visible tab or querying another window", async () => {
  const panel = await openPanel()
  try {
    await panel.current().actions.togglePicking()
    await panel.add("one")
    await panel.changeTab(second)
    await panel.current().actions.togglePicking()
    await panel.add("two")
    panel.onUpdated.emit(first.id, { status: "complete" }, { ...protectedTab, active: false })
    panel.onUpdated.emit(first.id, { url: first.url }, { ...first, active: false })
    panel.onUpdated.emit(3, { status: "complete" }, { id: 3, windowId: 8, active: true })
    expect(panel.query).toHaveBeenCalledTimes(2)
    expect(panel.ports[0]?.disconnect).toHaveBeenCalledOnce()
    expect(panel.current()).toMatchObject({ tab: second, picking: true, marks: [{ mark: { id: "two" } }] })
    await panel.changeTab(first)
    expect(panel.current().marks).toEqual([])
  } finally {
    panel.stop()
  }
})

it("restores only drawing data on the new top-level document for the same tab and URL", async () => {
  const panel = await openPanel()
  const sender = { id: "extension", tab: first, frameId: 0, documentId: "new" }
  const ready = { live: "ready" }
  try {
    const { actions } = panel.current()
    await actions.togglePicking()
    await panel.add("one")
    actions.changeNote("one", "This note stays in the panel")
    actions.changeColor("one", "green")
    const saved = panel.current().marks
    await panel.changeTab(second)
    panel.receive(ready, { ...sender, frameId: 1 })
    panel.receive(ready, { ...sender, tab: { ...first, url: first.url + "#other" } })
    panel.receive(ready, { ...sender, tab: second })
    expect(panel.connect).toHaveBeenCalledOnce()
    panel.receive(ready, sender)
    expect(panel.connect).toHaveBeenLastCalledWith(first.id, { name: "live-panel", documentId: "new" })
    expect(panel.sendMessage).toHaveBeenLastCalledWith(first.id, {
      live: "restore", marks: [{ id: "one", selector: mark.selector, fractions: mark.fractions, color: "green" }],
    }, { documentId: "new" })
    expect(panel.current().marks).toEqual([])
    expect(panel.ports[0]?.disconnect).toHaveBeenCalledOnce()
    await panel.changeTab(first)
    expect(panel.current()).toMatchObject({ picking: false, marks: saved })
    await actions.togglePicking()
    panel.ports[0]?.onDisconnect.emit()
    expect(panel.current().picking).toBe(true)
    expect(panel.connect).toHaveBeenCalledTimes(2)
    expect(panel.capture).toHaveBeenCalledOnce()
  } finally {
    panel.stop()
  }
  expect(panel.ports[1]?.disconnect).toHaveBeenCalledOnce()
})

it("redraws a picture whose decoding finished after the replacement document was ready", async () => {
  const panel = await openPanel()
  try {
    await panel.current().actions.togglePicking()
    const decoding = Promise.withResolvers<undefined>()
    const resume = Promise.withResolvers<undefined>()
    panel.decode.mockImplementationOnce(() => {
      decoding.resolve(undefined)
      return resume.promise
    })
    panel.receive({ live: "mark", mark })
    await decoding.promise
    panel.ports[0]?.onDisconnect.emit()
    panel.receive({ live: "ready" }, { id: "extension", tab: first, frameId: 0, documentId: "new" })
    const restored = panel.nextCommand()
    resume.resolve(undefined)
    expect(await restored).toEqual([first.id, {
      live: "restore", marks: [{ id: mark.id, selector: mark.selector, fractions: mark.fractions, color: "blue" }],
    }])
    expect(panel.current().marks).toMatchObject([{ mark, dataUrl }])
  } finally {
    panel.stop()
  }
})

it("ignores another window and pauses immediately on a rapid switch before the tab lookup completes", async () => {
  const panel = await openPanel()
  try {
    await panel.current().actions.togglePicking()
    await panel.add("one")
    panel.onActivated.emit({ tabId: second.id, windowId: 8 })
    expect(panel.current().picking).toBe(true)
    expect(panel.query).toHaveBeenCalledOnce()

    const delayed = Promise.withResolvers<(typeof first)[]>()
    panel.query.mockReturnValueOnce(delayed.promise)
    panel.onActivated.emit({ tabId: second.id, windowId: first.windowId })
    expect(panel.sendMessage).toHaveBeenLastCalledWith(first.id, { live: "mode", picking: false })
    expect(panel.current).toThrow("Missing panel snapshot")
    await panel.changeTab(first)
    delayed.resolve([second])
    await panel.current().actions.togglePicking()
    expect(panel.current()).toMatchObject({ tab: first, picking: true, marks: [{ mark: { id: "one" } }] })
    expect(panel.connect).toHaveBeenCalledOnce()
  } finally {
    panel.stop()
  }
})

it("finishes a delayed picture on the originating tab and discards a late picture after navigation", async () => {
  const panel = await openPanel()
  try {
    await panel.current().actions.togglePicking()
    for (const navigation of [false, true]) {
      const decoding = Promise.withResolvers<undefined>()
      const resume = Promise.withResolvers<undefined>()
      panel.decode.mockImplementationOnce(() => {
        decoding.resolve(undefined)
        return resume.promise
      })
      const id = navigation ? "late" : "saved"
      const message = { live: "mark", mark: { ...mark, id } }
      panel.receive(message)
      await decoding.promise
      panel.receive(message)
      await panel.current().actions.submit()
      expect(panel.current()).toMatchObject({ pendingMark: id, sending: false })
      if (navigation) {
        const url = first.url + "#page"
        await panel.updateActiveTab({ ...first, url }, { url })
      } else {
        await panel.changeTab(second)
      }
      const sent = panel.nextCommand()
      resume.resolve(undefined)
      expect(await sent).toEqual([first.id, { live: navigation ? "discarded" : "accepted", id }])
      expect(panel.current().marks).toEqual([])
      if (!navigation) {
        await panel.changeTab(first)
        expect(panel.current().marks).toMatchObject([{ mark: { id } }])
        await panel.current().actions.togglePicking()
      }
    }
    expect(panel.capture).toHaveBeenCalledTimes(2)
    expect(panel.fetchRequest).not.toHaveBeenCalled()
  } finally {
    panel.stop()
  }
})

it("does not apply an obsolete drawing acknowledgement, foreign event or failed connection", async () => {
  const panel = await openPanel()
  try {
    const { actions } = panel.current()
    panel.sendMessage.mockResolvedValueOnce(false)
    await actions.togglePicking()
    expect(panel.current()).toMatchObject({ needsReload: true, picking: false })
    await actions.reload()
    expect(panel.reload).toHaveBeenCalledWith(first.id)
    expect(panel.current().needsReload).toBe(false)
    const delayed = Promise.withResolvers<boolean>()
    panel.sendMessage.mockReturnValueOnce(delayed.promise)
    const starting = actions.togglePicking()
    await panel.changeTab(second)
    expect(panel.sendMessage).toHaveBeenLastCalledWith(first.id, { live: "mode", picking: false })
    delayed.resolve(true)
    await starting
    await panel.changeTab(first)
    expect(panel.current().picking).toBe(false)
    expect(panel.connect).not.toHaveBeenCalled()
    const message = { live: "mark", mark }
    expect(panel.receive(message, { id: "other", tab: first })).not.toHaveBeenCalled()
    expect(panel.receive(message, { id: "extension", tab: { ...first, id: 3 } })).not.toHaveBeenCalled()
    expect(panel.receive({ live: "mark" })).not.toHaveBeenCalled()
    await actions.togglePicking()
    expect(panel.receive({ live: "cancelled" }, { id: "extension", tab: { ...first, url: first.url + "#old" } }))
      .not.toHaveBeenCalled()
    expect(panel.current().picking).toBe(true)
    panel.ports[0]?.onDisconnect.emit()
    expect(panel.current().picking).toBe(false)
    expect(panel.capture).not.toHaveBeenCalled()
  } finally {
    panel.stop()
  }
})

it("stores only drawing failure codes and clears them after a successful retry", async () => {
  const panel = await openPanel()
  try {
    const { actions } = panel.current()
    panel.sendMessage.mockResolvedValueOnce(false)
    await actions.togglePicking()
    panel.reload.mockRejectedValueOnce(new Error("Browser reload failed"))
    await actions.reload()
    expect(panel.current()).toMatchObject({ needsReload: true, drawingError: "ReloadFailed" })
    await actions.reload()
    expect(panel.current().drawingError).toBeUndefined()
    await actions.togglePicking()
    panel.capture.mockRejectedValueOnce(new Error("Browser capture failed"))
    const discarded = panel.nextCommand()
    panel.receive({ live: "mark", mark })
    expect(await discarded).toEqual([first.id, { live: "discarded", id: mark.id }])
    expect(panel.current()).toMatchObject({ marks: [], drawingError: "CaptureFailed" })
    await panel.add(mark.id)
    expect(panel.current().drawingError).toBeUndefined()
  } finally {
    panel.stop()
  }
})

it("keeps the draft and no server text after a refused or malformed submission", async () => {
  const panel = await openPanel()
  try {
    const { actions } = panel.current()
    await actions.togglePicking()
    await panel.add(mark.id)
    actions.changeNote(mark.id, "Megjegyzés")
    const marks = panel.current().marks
    panel.fetchRequest.mockResolvedValueOnce(Response.json({
      _tag: "SubmissionInputRefused", reason: "missing-or-invalid-screenshot", message: "Untrusted message",
    }, { status: 400 })).mockResolvedValueOnce(new Response("Unexpected server text", { status: 500 }))
    await actions.submit()
    expect(panel.current().status).toStrictEqual({
      kind: "error", failure: { _tag: "SubmissionInputRefused", reason: "missing-or-invalid-screenshot" },
    })
    expect(panel.current().marks).toEqual(marks)
    await actions.submit()
    expect(panel.current().status).toStrictEqual({ kind: "error", failure: { _tag: "RequestFailed", status: 500 } })
    expect(panel.current().marks).toEqual(marks)
  } finally {
    panel.stop()
  }
})

it("keeps the original draft and never posts it to a new Desk while reading the address", async () => {
  const panel = await openPanel()
  try {
    const { actions } = panel.current()
    await actions.togglePicking()
    await panel.add("counter")
    actions.changeNote("counter", "Első megjegyzés")
    actions.setSession("session-1")
    actions.setIssue("SHOP-1")
    const address = Promise.withResolvers<{ [config.addressKey]: string }>()
    panel.storage.get.mockReturnValueOnce(address.promise)
    const submitted = actions.submit()
    expect(panel.storage.get).toHaveBeenCalledWith(config.addressKey)
    panel.resetTargets()
    address.resolve({ [config.addressKey]: "https://next.example" })
    await submitted
    expect(panel.fetchRequest).not.toHaveBeenCalled()
    expect(panel.sendMessage).not.toHaveBeenCalledWith(first.id, { live: "clear" })
    expect(panel.current()).toMatchObject({
      sending: false, sessionId: "", issueKey: "",
      marks: [{ mark: { id: "counter" }, note: "Első megjegyzés", dataUrl }],
      status: { kind: "error", failure: { _tag: "ConnectionChanged" } },
    })
  } finally {
    panel.stop()
  }
})

it("retains a failed draft, then clears only the submitted tab after switching during the request", async () => {
  const panel = await openPanel()
  const response = Promise.withResolvers<Response>()
  const fetchRequest = panel.fetchRequest.mockRejectedValueOnce(new Error("offline")).mockImplementationOnce(() => {
    panel.resetTargets()
    return response.promise
  })
  try {
    const { actions } = panel.current()
    await actions.togglePicking()
    await panel.add("counter")
    actions.changeNote("counter", "Megjegyzés")
    await actions.submit()
    expect(panel.current()).toMatchObject({
      sending: false, marks: [{ note: "Megjegyzés" }],
      status: { kind: "error", failure: { _tag: "ServerUnavailable" } },
    })
    panel.onUpdated.emit(first.id, { title: "Új cím" }, { ...first, active: true })
    const submitted = actions.submit()
    expect(panel.current().sending).toBe(true)
    await actions.submit()
    await panel.changeTab(second)
    await panel.current().actions.togglePicking()
    await panel.add("other")
    response.resolve(Response.json({
      id: "submission-1", sentAt: "2026-12-15T10:00:00.000Z",
      pageUrl: first.url, pageTitle: "Új cím",
      marks: [{ picture: { src: `${mediaPrefix}submission-1/1.png`, width: 12, height: 8, x: 0, y: 0, w: 1, h: 1 }, note: "Megjegyzés" }],
    }))
    await submitted
    expect(fetchRequest).toHaveBeenCalledTimes(2)
    expect(fetchRequest.mock.lastCall?.[1]?.body).toContain('"pageTitle":"Új cím"')
    expect(panel.sendMessage).toHaveBeenLastCalledWith(first.id, { live: "clear" })
    expect(panel.current().marks).toMatchObject([{ mark: { id: "other" } }])
    await panel.changeTab(first)
    expect(panel.current()).toMatchObject({
      sending: false, marks: [], status: { kind: "success", submissionsUrl: "https://desk.example/?screen=submissions" },
    })
  } finally {
    panel.stop()
  }
})
