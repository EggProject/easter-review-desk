import { seedBrowserUser } from "@easter-review-desk/browser-harness/browser/login"
import { randomUUID } from "node:crypto"
import { decodeBrowserAccess } from "@easter-review-desk/test-fixtures/server/auth/browser-user"
import { connect } from "@easter-review-desk/test-fixtures/server/mcp/integration/http"

export function client(dataFolder: string, origin: string) {
  const input = JSON.stringify({ dataFolder, origin, mcp: true, email: randomUUID() + "@example.invalid", password: randomUUID() })
  const { token: access, protocolVersion } = decodeBrowserAccess(seedBrowserUser(input))
  const token = () => Promise.resolve(access)
  return (name: string, run: Parameters<typeof connect>[2], sessionId?: string) =>
    connect({ origin, protocolVersion, token, ...(sessionId === undefined ? {} : { sessionId }) }, name, run)
}
