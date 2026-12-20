import { config } from "../../config/settings.ts"

const storeHosts = new Set(config.excludedHosts)

// Chrome never lets an extension script or photograph its own pages, the store
// or another extension's page, so these are refused before a request is made.
export function restrictedPage(url: string | undefined): boolean {
  if (url === undefined || !URL.canParse(url)) return true
  const page = new URL(url)
  if (!config.protocols.some((protocol) => protocol === page.protocol)) return true
  if (storeHosts.has(page.hostname)) return true
  return page.hostname === config.restrictedHost && page.pathname.startsWith(config.restrictedPath)
}
