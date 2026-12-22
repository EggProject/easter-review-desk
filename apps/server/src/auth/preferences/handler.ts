import { isPreferencesPatch, Preferences } from "@easter-review-desk/contract/http/preferences/preferences"
import { themeConfig } from "@easter-review-desk/theme/config"
import { Predicate, Record, Schema } from "effect"
import type { Identity } from "../identity.ts"

const registered = (theme: unknown) => themeConfig.themes.some(({ id }) => id === theme)

export function preferencesResponse(user: object) {
  const values = Record.map(Preferences.fields, (schema, key) => {
    const value = Predicate.hasProperty(user, key) ? user[key] : null
    if (key === "theme" && !registered(value)) return null
    return Schema.is(schema)(value) ? value : null
  })
  return Response.json(values, { headers: { "cache-control": "no-store" } })
}

export async function patchPreferences(auth: Identity, request: Request, userId: string, publish: () => void) {
  const body: unknown = await request.json().catch(() => undefined)
  if (!isPreferencesPatch(body) || (body.theme !== undefined && !registered(body.theme))) {
    return new Response(null, { status: 400 })
  }
  await auth.api.updateUser({ headers: request.headers, body })
  const user = await (await auth.$context).internalAdapter.findUserById(userId)
  if (!user) return new Response(null, { status: 401, headers: { "cache-control": "no-store" } })
  const response = preferencesResponse(user)
  publish()
  return response
}
