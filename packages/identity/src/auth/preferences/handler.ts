import { isPreferencesPatch, Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { registeredTheme } from "@easter-review-desk/theme-registry/theme-registry"
import { isAPIError } from "better-auth/api"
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

export type PreferencesWrite = () => Promise<Response>

export async function patchPreferences(auth: Identity, request: Request, userId: string): Promise<Response | PreferencesWrite> {
  const body: unknown = await request.json().catch(() => undefined)
  if (!isPreferencesPatch(body) || (body.theme !== undefined && !registeredTheme(body.theme))) {
    return new Response(null, { status: 400 })
  }
  return async () => {
    const updated = await auth.api.updateUser({ headers: request.headers, body }).catch((error: unknown) => {
      if (isAPIError(error) && error.status === "UNAUTHORIZED") return null
      throw error
    })
    const user = updated === null ? null : await (await auth.$context).internalAdapter.findUserById(userId)
    if (!user) return new Response(null, { status: 401, headers: { "cache-control": "no-store" } })
    return preferencesResponse(user)
  }
}
