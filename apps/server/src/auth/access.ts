import { frameBindingPath, htmlPrefix } from "@easter-review-desk/frame-messages/frame-messages"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { patchPreferences, preferencesResponse } from "./preferences/handler.ts"
import { apiPrefix, submissionPath } from "../runtime/request-trust.ts"
import { isExtensionOrigin } from "../config.ts"
import { htmlSession, redeemPath } from "./html.ts"
import { transfers } from "../mcp/media/transfers.ts"
import { protectedMcp } from "./mcp.ts"
import type { Identity } from "./identity.ts"

const discovery = new Set([
  "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp",
  "/.well-known/oauth-authorization-server/api/auth",
])
const endpoints = new Set([
  "/api/auth/oauth2/authorize", "/api/auth/oauth2/token", "/api/auth/oauth2/consent",
  "/api/auth/oauth2/revoke", "/api/auth/jwks",
  "/api/auth/sign-in/email", "/api/auth/sign-out", "/api/auth/get-session",
  "/api/auth/api-key/create", "/api/auth/api-key/delete", "/api/auth/api-key/list",
])
const denied = () => new Response(null, { status: 401, headers: { "cache-control": "no-store" } })

export function access(auth: Identity, secret: string, desk: string, html: string,
  dispatch: (request: Request) => Promise<Response>, now: () => number, publishPreferences: () => void) {
  const files = transfers(desk, secret, now)
  const mcp = protectedMcp(auth, desk, files, dispatch)
  const tickets = htmlSession(auth, secret, html)
  return async (request: Request, path: string): Promise<Response | undefined> => {
    if (path === redeemPath) return tickets.redeem(request, desk)
    if (path.startsWith(htmlPrefix) || path === frameBindingPath) return await tickets.permits(request) ? undefined : denied()
    if (path === "/mcp/file") return files.handle(request, dispatch)
    if (path === "/mcp") return mcp(request)
    if (discovery.has(path)) return auth.handler(request)
    if (!path.startsWith(apiPrefix)) return
    const key = request.headers.get("x-api-key")
    if (key !== null || isExtensionOrigin(request.headers.get("origin") ?? "")) {
      const allowed = request.method === "POST" && path === submissionPath ||
        request.method === "GET" && (path === eventsRoutes.stream || path === preferencesPath)
      if (!key || !allowed) return denied()
      const verified = await auth.api.verifyApiKey({ body: { key } })
      if (!verified.valid || !verified.key) return denied()
      if (path !== preferencesPath) return
      const user = await (await auth.$context).internalAdapter.findUserById(verified.key.referenceId)
      return user ? preferencesResponse(user) : denied()
    }
    if (endpoints.has(path)) return auth.handler(request)
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) return denied()
    if (path === preferencesPath) {
      if (request.method === "GET") return preferencesResponse(session.user)
      if (request.method === "PATCH") return patchPreferences(auth, request, session.user.id, publishPreferences)
    }
    if (path === "/api/html-ticket" && request.method === "POST") {
      return new Response(await tickets.issue(session.session), { headers: { "cache-control": "no-store" } })
    }
    return
  }
}
