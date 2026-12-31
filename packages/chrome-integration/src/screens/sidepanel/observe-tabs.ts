import type { DeskConnection } from "@easter-review-desk/extension-sign-in/extension-sign-in"
import { decodePageMessage } from "@easter-review-desk/page-capture/messages"
import { livePanelPort } from "@easter-review-desk/page-capture/panel-message"
import { createTabDrafts, type PanelSnapshot } from "@easter-review-desk/tab-drafts/tab-drafts"
import { Option } from "effect"
import { readActiveTab } from "../../live/capture/active-tab.ts"
import type { PageAccess } from "../../live/capture/page-access.ts"
import { sendToTab } from "../../live/capture/send-to-tab.ts"

export function observePanelTabs(connection: DeskConnection, access: PageAccess, show: (snapshot: PanelSnapshot | undefined) => void) {
  const drafts = createTabDrafts({
    connection,
    sendToTab,
    capture: request => chrome.runtime.sendMessage(request),
    connect: (tabId, documentId) => chrome.tabs.connect(tabId, { name: livePanelPort, ...(documentId && { documentId }) }),
    reload: tabId => chrome.tabs.reload(tabId),
  }, show)
  let windowId: number | undefined
  let query = 0

  async function refresh() {
    const current = ++query
    const tab = await readActiveTab(access).catch(() => null)
    if (current !== query) return
    if (tab) windowId = tab.windowId
    drafts.select(tab)
  }

  function activated(info: { tabId: number; windowId: number }) {
    if (windowId !== undefined && info.windowId !== windowId) return
    // Stop input immediately. A newer activation can overtake tabs.query.
    drafts.pauseUnless(info.tabId)
    void refresh()
  }

  function removed(tabId: number) {
    drafts.forget(tabId)
    void refresh()
  }

  function updated(tabId: number, change: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab) {
    const draft = drafts.get(tabId)
    if (change.url !== undefined || change.status !== undefined) {
      // Chrome hides both URL fields on protected pages. A reload retains the committed URL.
      if (draft && draft.snapshot().tab.url !== (change.url ?? tab.url)) drafts.forget(tabId)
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
    resetTargets: drafts.resetTargets,
    stop() {
      query++
      chrome.tabs.onActivated.removeListener(activated)
      chrome.tabs.onRemoved.removeListener(removed)
      chrome.tabs.onUpdated.removeListener(updated)
      chrome.runtime.onMessage.removeListener(receive)
      drafts.close()
    },
  }
}
