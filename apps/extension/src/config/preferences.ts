import { isPreferences, preferencesPath, type Preferences } from "@easter-review-desk/contract/http/preferences/preferences"
import { deskEndpoint } from "../live/submit/desk-url.ts"
import type { ServerAddressStorage } from "./server-address.ts"

export async function readPreferences(
  storage: Pick<ServerAddressStorage, "get">,
  fetchImpl: typeof fetch = fetch,
): Promise<Preferences | undefined> {
  const endpoint = await deskEndpoint(storage, preferencesPath)
  if ("failure" in endpoint || !endpoint.headers["x-api-key"]) return
  try {
    const response = await fetchImpl(endpoint.url, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      headers: endpoint.headers,
    })
    if (!response.ok) return
    const value: unknown = await response.json()
    if (isPreferences(value)) return value
  } catch {
    // The existing connection alert reports authentication and network failures.
  }
}
