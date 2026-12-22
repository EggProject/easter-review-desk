import { restrictedPage } from "./page-access.ts"

export interface ActiveTab {
  id: number
  windowId: number
  url: string | undefined
  title: string
  restricted: boolean
}

export async function readActiveTab(): Promise<ActiveTab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined) return null
  return {
    id: tab.id,
    windowId: tab.windowId,
    url: tab.url,
    title: tab.title ?? "",
    restricted: restrictedPage(tab.url),
  }
}
