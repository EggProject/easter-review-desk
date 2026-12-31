export const addressKey = "deskServerUrl"

export interface ServerAddressStorage {
  get(key: string): Promise<Record<string, unknown>>
  set(items: Record<string, string>): Promise<void>
}

export interface PreferenceStorage extends ServerAddressStorage {
  remove(key: string): Promise<void>
  observe(listener: (changes: Record<string, { newValue?: unknown }>) => void): () => void
}

export async function readServerAddress(storage: Pick<ServerAddressStorage, "get">) {
  const items = await storage.get(addressKey)
  const address = items[addressKey]
  return typeof address === "string" ? address : undefined
}

export function saveServerAddress(storage: Pick<ServerAddressStorage, "set">, address: string) {
  return storage.set({ [addressKey]: address })
}
