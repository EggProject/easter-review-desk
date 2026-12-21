import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { fileURLToPath } from "node:url"
import { connect } from "../../../../apps/server/test/mcp/integration/http.ts"

export function client(dataFolder: string, origin: string) {
  const seed = fileURLToPath(new URL("../../../../apps/server/test/auth/browser-user.ts", import.meta.url))
  const input = JSON.stringify({ dataFolder, origin, mcp: true, email: randomUUID() + "@example.invalid", password: randomUUID() })
  const access = execFileSync("bun", [seed], { input, encoding: "utf8" }).trim()
  const token = () => Promise.resolve(access)
  return (name: string, run: Parameters<typeof connect>[2], sessionId?: string) =>
    connect({ origin, token, sessionId }, name, run)
}
