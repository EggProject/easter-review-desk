const storeHosts = new Set(["chromewebstore.google.com"])

// Chrome never lets an extension script or photograph its own pages, the store
// or another extension's page, so these are refused before a request is made.
export function restrictedPage(url: string | undefined): boolean {
  if (url === undefined || !URL.canParse(url)) return true
  const page = new URL(url)
  if (page.protocol !== "http:" && page.protocol !== "https:") return true
  if (storeHosts.has(page.hostname)) return true
  return page.hostname === "chrome.google.com" && page.pathname.startsWith("/webstore")
}
