import { announceSession } from "../../src/mcp/session/client.ts"

export const workers = ["worker-22", "worker-27"] as const

export async function announceWorker(server: URL, id: string) {
  const result = await announceSession(id, (init, path) => fetch(new URL(path, server), init))
  if ("isError" in result || result.id !== id) throw new Error(JSON.stringify(result))
}
