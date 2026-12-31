import type { ExtensionSettings } from "@easter-review-desk/extension-sign-in/settings"

export type PageAccess = Pick<ExtensionSettings, "protocols" | "excludedHosts" | "restrictedHost" | "restrictedPath">

// Chrome never lets an extension script or photograph its own pages, the store
// or another extension's page, so these are refused before a request is made.
export function restrictedPage(config: PageAccess, url: string | undefined): boolean {
  if (url === undefined || !URL.canParse(url)) return true
  const page = new URL(url)
  if (!config.protocols.some((protocol) => protocol === page.protocol)) return true
  if (config.excludedHosts.includes(page.hostname)) return true
  return page.hostname === config.restrictedHost && page.pathname.startsWith(config.restrictedPath)
}
