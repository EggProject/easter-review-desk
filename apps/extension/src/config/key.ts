import type { ServerAddressStorage } from "./server-address.ts"
import { config } from "./settings.ts"

export function keySlot(address: string) {
  const url = URL.parse(address)
  return url && config.protocols.some(protocol => protocol === url.protocol)
    ? config.apiKeyPrefix + url.origin : undefined
}

export async function readKey(storage: Pick<ServerAddressStorage, "get">, address: string) {
  const slot = keySlot(address)
  if (!slot) return ""
  const value = (await storage.get(slot))[slot]
  return typeof value === "string" ? value : ""
}

export async function keyHeaders(storage: Pick<ServerAddressStorage, "get">, endpoint: string): Promise<Record<string, string>> {
  const value = await readKey(storage, endpoint)
  return value ? { "x-api-key": value } : {}
}
