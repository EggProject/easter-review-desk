import { isPreferences, preferencesPath, type Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { deskEndpoint } from "../live/submit/desk-url.ts"
import type { DeskConnection } from "../extension-sign-in.ts"

export async function readPreferences(
  connection: DeskConnection,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<Preferences | undefined> {
  const endpoint = await deskEndpoint(connection, preferencesPath)
  if (signal?.aborted || "failure" in endpoint || Object.keys(endpoint.headers).length === 0) return
  try {
    const response = await fetchImpl(endpoint.url, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      headers: endpoint.headers,
      ...(signal && { signal }),
    })
    if (!response.ok) return
    const value: unknown = await response.json()
    if (isPreferences(value)) return value
  } catch {
    // The existing connection alert reports authentication and network failures.
  }
}
