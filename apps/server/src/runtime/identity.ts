import { config, isExtensionOrigin, apiPrefix, submissionPath } from "../settings.ts"
import { authorize, type Identity, protectedMcp } from "@easter-review-desk/identity/identity"
import { transfers } from "@easter-review-desk/hyper-transport/mcp/media/transfers"
import { register } from "@easter-review-desk/hyper-transport/mcp/registration/register"

export function access(auth: Identity, secret: string, desk: string, html: string,
  dispatch: (request: Request) => Promise<Response>, now: () => number, publishPreferences: () => void) {
  const files = transfers(config.mcp, desk, secret, now)
  const send = (init: RequestInit, path: string) => dispatch(new Request(new URL(path, desk), init))
  const mcp = protectedMcp(auth, desk, config, (server) => { register(server, Object.assign(send, { files }), desk, config.mcp.skillUri) })
  return authorize(auth, secret, desk, html, {
    apiPrefix, submissionPath, isExtensionOrigin, mcp, publishPreferences,
    file: (request) => files.handle(request, dispatch),
  })
}
