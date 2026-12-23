import { isPreferencesPatch, type Preferences } from "@easter-review-desk/contract/http/preferences/preferences"

// These single-user fixtures have no auth database. Keep their choices local to each server.
export function fixturePreferences() {
  let choices: Preferences = { theme: null, mode: null, language: null }
  return async (request: Request) => {
    if (request.method === "PATCH") {
      const patch: unknown = await request.json().catch(() => null)
      if (!isPreferencesPatch(patch)) return new Response(null, { status: 400 })
      choices = { ...choices, ...patch }
    } else if (request.method !== "GET") return new Response(null, { status: 405 })
    return Response.json(choices, { headers: { "cache-control": "no-store" } })
  }
}
