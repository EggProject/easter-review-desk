import { registerConnection } from "../extension-connection.ts"
import { extensionClientId, extensionClientPrefix, extensionRedirect, extensionResource } from "./extension-client.ts"
import type { Identity } from "./identity.ts"

const error = (status: 400 | 500) => Response.json({
  error: status === 400 ? "invalid_request" : "server_error",
}, { status, headers: { "cache-control": "no-store", pragma: "no-cache" } })

export async function exchangeToken(auth: Identity, desk: string, request: Request) {
  const origin = request.headers.get("origin")
  const registered = origin !== null && auth.extension.origins.includes(origin)
  if (!registered && origin?.startsWith("chrome-extension:")) return error(400)

  const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()
  if (mediaType !== "application/x-www-form-urlencoded") return registered ? error(400) : auth.handler(request)
  const form = new URLSearchParams(await request.clone().text())
  if (!registered) {
    return form.getAll("client_id").some(client => client.startsWith(extensionClientPrefix)) ? error(400) : auth.handler(request)
  }
  // These six fields must each occur exactly once for a public client.
  if (form.size !== 6 || form.get("grant_type") !== "authorization_code" || form.get("client_id") !== extensionClientId(desk) ||
    !form.get("code") || !/^[A-Za-z0-9._~-]{43,128}$/.test(form.get("code_verifier") ?? "") ||
    form.get("resource") !== extensionResource(desk) || form.get("redirect_uri") !== extensionRedirect(origin) ||
    request.headers.has("authorization") || request.headers.has("cookie") || request.headers.has("dpop")) return error(400)

  const response = await auth.handler(request)
  if (!response.ok) return response
  try {
    await registerConnection(auth, desk, origin, response)
    return response
  } catch {
    return error(500)
  }
}
