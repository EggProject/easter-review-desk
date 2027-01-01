import { Schema } from "effect"
import { extensionOrigin, extensionScheme } from "../settings.ts"

export const extensionClientPrefix = "review-desk-extension@"

// A store can be reopened on another Desk origin. Each public client
// remains bound to one resource, including the port of that issuer.
export function extensionClientId(desk: string): string {
  return extensionClientPrefix + new URL(desk).origin
}

const basicScopes = ["extension:submit", "extension:events", "extension:theme"] as const
export const extensionScopes = [...basicScopes, "extension:draft-image-limit"] as const
const allowedScopes = new Set<string>(extensionScopes)

export function permitsExtensionGrant(scopes: readonly string[]): boolean {
  const granted = new Set(scopes)
  return granted.size === scopes.length && scopes.every(scope => allowedScopes.has(scope)) &&
    basicScopes.every(scope => granted.has(scope))
}

export function extensionResource(desk: string): string {
  return new URL("/api/extension", desk).href
}

export function extensionRedirect(origin: string): string {
  const identifier = Schema.decodeUnknownSync(extensionOrigin)(origin).slice(extensionScheme.length)
  return `https://${identifier}.chromiumapp.org/`
}
