import { isPreferencesPatch, Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { registeredTheme } from "@easter-review-desk/theme-registry/theme-registry"
import { isAPIError } from "better-auth/api"
import { updatePreferences, type CommitPreferences } from "./commit.ts"
import { Predicate, Record, Schema } from "effect"
import type { Identity } from "../identity.ts"

export function preferencesResponse(user: object) {
  const values = Record.map(Preferences.fields, (schema, key) => {
    const value = Predicate.hasProperty(user, key) ? user[key] : null
    if (key === "theme" && !registeredTheme(value)) return null
    return Schema.is(schema)(value) ? value : null
  })
  return Response.json(values, { headers: { "cache-control": "no-store" } })
}

export type PreferencesWrite = (commit: CommitPreferences) => Promise<Response>

export async function patchPreferences(
  auth: Identity, request: Request, session: { readonly id: string; readonly userId: string },
): Promise<Response | PreferencesWrite> {
  const body: unknown = await request.json().catch(() => undefined)
  if (!isPreferencesPatch(body) || (body.theme !== undefined && !registeredTheme(body.theme))) {
    return new Response(null, { status: 400 })
  }
  return async (commit) => {
    const user = await updatePreferences(auth, request.headers, body, session, commit).catch((error: unknown) => {
      if (isAPIError(error) && error.status === "UNAUTHORIZED") return null
      throw error
    })
    if (!Predicate.isObject(user)) return new Response(null, { status: 401, headers: { "cache-control": "no-store" } })
    return preferencesResponse(user)
  }
}
