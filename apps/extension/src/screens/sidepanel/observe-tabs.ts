import { Option } from "effect"
import { readActiveTab } from "../../live/capture/active-tab.ts"
import { decodePageMessage } from "../../live/capture/messages.ts"
import { createTabDraft, type PanelSnapshot, type TabDraft } from "./tab-draft.ts"

export function observePanelTabs(show: (snapshot: PanelSnapshot | undefined) => void) {
  const drafts = new Map<number, TabDraft>()
  let active: TabDraft | undefined
  let windowId: number | undefined
  let query = 0

  function leaveActiveTab() {
    const previous = active
    active = undefined
    previous?.pause()
    show(undefined)
  }

  function forget(tabId: number) {
    const draft = drafts.get(tabId)
    if (!draft) return
    if (active === draft) {
      active = undefined
      show(undefined)
    }
    drafts.delete(tabId)
    draft.close()
  }

  async function refresh() {
    const current = ++query
    const tab = await readActiveTab().catch(() => null)
    if (current !== query) return
    let next = tab ? drafts.get(tab.id) : undefined
    if (active && active !== next) leaveActiveTab()
    if (tab) {
      windowId = tab.windowId
      if (next && next.snapshot().tab.url !== tab.url) {
        forget(tab.id)
        next = undefined
      }
      if (!next) {
        const draft = createTabDraft(tab, () => {
          if (active === draft) show(draft.snapshot())
        })
        drafts.set(tab.id, draft)
        next = draft
      } else {
        next.setTitle(tab.title)
      }
    }
    active = next
    show(active?.snapshot())
  }

  function activated(info: { tabId: number; windowId: number }) {
    if (windowId !== undefined && info.windowId !== windowId) return
    // Stop input immediately. A newer activation can overtake tabs.query.
    if (active && active.snapshot().tab.id !== info.tabId) leaveActiveTab()
    void refresh()
  }

  function removed(tabId: number) {
    forget(tabId)
    void refresh()
  }

  function updated(tabId: number, change: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab) {
    const draft = drafts.get(tabId)
    if (change.url !== undefined || change.status !== undefined) {
      // Chrome hides both URL fields on protected pages. A reload retains the committed URL.
      if (draft && draft.snapshot().tab.url !== (change.url ?? tab.url)) forget(tabId)
      if (tab.active && (windowId === undefined || tab.windowId === windowId)) void refresh()
    } else if (change.title !== undefined) {
      draft?.setTitle(change.title)
    }
  }

  function receive(value: unknown, sender: chrome.runtime.MessageSender, respond: (response?: unknown) => void) {
    if (sender.id !== chrome.runtime.id || sender.tab?.id === undefined || sender.tab.windowId !== windowId) return
    const draft = drafts.get(sender.tab.id)
    if (!draft || sender.tab.url !== draft.snapshot().tab.url) return
    const message = Option.getOrUndefined(decodePageMessage(value))
    if (!message) return
    respond(true)
    if (message.live === "ready") {
      if (sender.documentId && sender.frameId === 0) draft.restore(sender.documentId)
    } else if (message.live === "cancelled") draft.cancelPicking()
    else void draft.capture(message.mark)
  }

  chrome.tabs.onActivated.addListener(activated)
  chrome.tabs.onRemoved.addListener(removed)
  chrome.tabs.onUpdated.addListener(updated)
  chrome.runtime.onMessage.addListener(receive)
  void refresh()

  return {
    resetTargets() {
      for (const draft of drafts.values()) draft.resetTargets()
    },
    stop() {
      query++
      chrome.tabs.onActivated.removeListener(activated)
      chrome.tabs.onRemoved.removeListener(removed)
      chrome.tabs.onUpdated.removeListener(updated)
      chrome.runtime.onMessage.removeListener(receive)
      active = undefined
      for (const draft of drafts.values()) draft.close()
      drafts.clear()
    },
  }
}
