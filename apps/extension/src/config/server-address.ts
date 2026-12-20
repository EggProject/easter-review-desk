import { config } from "./settings.ts"

const key = config.addressKey

export interface ServerAddressStorage {
  get(key: string): Promise<Record<string, unknown>>
  set(items: Record<string, string>): Promise<void>
}

export async function readServerAddress(storage: Pick<ServerAddressStorage, "get">) {
  const items = await storage.get(key)
  const address = items[key]
  return typeof address === "string" ? address : undefined
}

export function saveServerAddress(storage: Pick<ServerAddressStorage, "set">, address: string) {
  return storage.set({ [key]: address })
}
