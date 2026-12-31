import { expect, it, vi } from "vitest"
import { createTabDrafts, type DraftActions, type PanelSnapshot } from "@easter-review-desk/tab-drafts/tab-drafts"

const first = { id: 1, title: "Cart", windowId: 7, url: "https://shop.example/cart", restricted: false }
const second = { ...first, id: 2 }

function panel() {
  const disconnect = vi.fn()
  const actions: DraftActions = {
    connection: {
      reconnectMs: 100,
      observe: () => vi.fn(),
      current: () => Promise.resolve({ origin: "https://desk.example", accountId: "user", headers: {} }),
    },
    sendToTab: vi.fn().mockResolvedValue(true),
    connect: () => ({ disconnect, onDisconnect: { addListener: vi.fn() } }),
    reload: vi.fn(),
    capture: vi.fn(),
  }
  let visible: PanelSnapshot | undefined
  const tabs = createTabDrafts(actions, snapshot => { visible = snapshot })
  return {
    actions, tabs, disconnect,
    current: () => {
      if (!visible) throw new Error("Missing panel snapshot")
      return visible
    },
  }
}

it("keeps separate targets in two tabs on the same URL and pauses only the tab being left", async () => {
  const { tabs, actions, current, disconnect } = panel()
  tabs.select(first)
  current().actions.setSession("first")
  await current().actions.togglePicking()
  expect(current().picking).toBe(true)
  tabs.select(second)
  expect(actions.sendToTab).toHaveBeenLastCalledWith(first.id, { live: "mode", picking: false })
  expect(current()).toMatchObject({ tab: second, picking: false, sessionId: "", issueKey: "" })
  current().actions.setIssue("second")
  tabs.select(first)
  expect(current()).toMatchObject({ tab: first, picking: false, sessionId: "first", issueKey: "" })
  tabs.select(second)
  expect(current()).toMatchObject({ tab: second, sessionId: "", issueKey: "second" })
  tabs.resetTargets()
  expect(current().issueKey).toBe("")
  tabs.select(first)
  expect(current().sessionId).toBe("")
  tabs.close()
  expect(disconnect).toHaveBeenCalledOnce()
  expect(tabs.get(first.id)).toBeUndefined()
  expect(tabs.get(second.id)).toBeUndefined()
})

it("keeps a renamed page and discards a navigated or closed tab", () => {
  const { tabs, current } = panel()
  tabs.select(first)
  current().actions.setIssue("cart")
  tabs.select({ ...first, title: "Cart (2)" })
  expect(current()).toMatchObject({ tab: { title: "Cart (2)" }, issueKey: "cart" })
  tabs.select({ ...first, url: first.url + "/other" })
  expect(current().issueKey).toBe("")
  current().actions.setIssue("other")
  tabs.forget(first.id)
  tabs.select(first)
  expect(current().issueKey).toBe("")
  tabs.close()
})
