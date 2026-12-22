import {
  isPreferences, preferencesPath, type Preferences, type PreferencesPatch,
} from "@easter-review-desk/contract/http/preferences/preferences"

async function requestPreferences(request: RequestInit): Promise<Preferences | undefined> {
  try {
    const response = await fetch(preferencesPath, { ...request, credentials: "same-origin", redirect: "error" })
    if (!response.ok) return
    const value: unknown = await response.json()
    if (isPreferences(value)) return value
  } catch {
    // A read falls back to the local choice. A failed write is handled by the initiating control.
  }
}

export function readPreferences() {
  return requestPreferences({ method: "GET" })
}

export function savePreferences(patch: PreferencesPatch) {
  return requestPreferences({
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  })
}
