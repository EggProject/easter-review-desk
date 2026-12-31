import type { ActiveTab } from "@easter-review-desk/tab-drafts/tab-drafts"
import { restrictedPage, type PageAccess } from "./page-access.ts"

export async function readActiveTab(access: PageAccess): Promise<ActiveTab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined) return null
  return {
    id: tab.id,
    windowId: tab.windowId,
    url: tab.url,
    title: tab.title ?? "",
    restricted: restrictedPage(access, tab.url),
  }
}
