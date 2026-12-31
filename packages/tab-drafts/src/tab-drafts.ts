import { createTabDraft, type ActiveTab, type DraftActions, type PanelSnapshot, type TabDraft } from "./tab-draft.ts"

export type { ActiveTab, DraftActions, PanelSnapshot }

export function createTabDrafts(browser: DraftActions, show: (snapshot: PanelSnapshot | undefined) => void) {
  const drafts = new Map<number, TabDraft>()
  let active: TabDraft | undefined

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

  function select(tab: ActiveTab | null) {
    let next = tab ? drafts.get(tab.id) : undefined
    if (active && active !== next) leaveActiveTab()
    if (tab) {
      if (next && next.snapshot().tab.url !== tab.url) {
        forget(tab.id)
        next = undefined
      }
      if (!next) {
        const draft = createTabDraft(tab, browser, () => {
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

  return {
    select,
    forget,
    get: (tabId: number) => drafts.get(tabId),
    pauseUnless(tabId: number) {
      if (active && active.snapshot().tab.id !== tabId) leaveActiveTab()
    },
    resetTargets: () => {
      for (const draft of drafts.values()) draft.resetTargets()
    },
    close() {
      active = undefined
      for (const draft of drafts.values()) draft.close()
      drafts.clear()
    },
  }
}
