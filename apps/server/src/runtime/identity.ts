import { authorize, type Identity, protectedMcp } from "@easter-review-desk/identity/identity"
import { config, isExtensionOrigin } from "../config.ts"
import { transfers } from "../mcp/media/transfers.ts"
import { register } from "../mcp/registration/register.ts"
import { apiPrefix, submissionPath } from "./request-trust.ts"

export function access(auth: Identity, secret: string, desk: string, html: string,
  dispatch: (request: Request) => Promise<Response>, now: () => number, publishPreferences: () => void) {
  const files = transfers(desk, secret, now)
  const send = (init: RequestInit, path: string) => dispatch(new Request(new URL(path, desk), init))
  const mcp = protectedMcp(auth, desk, config, (server) => { register(server, Object.assign(send, { files }), desk) })
  return authorize(auth, secret, desk, html, {
    apiPrefix, submissionPath, isExtensionOrigin, mcp, publishPreferences,
    file: (request) => files.handle(request, dispatch),
  })
}
