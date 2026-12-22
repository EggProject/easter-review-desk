import { keySlot, readKey } from "./key.ts"
import { config } from "./settings.ts"

const key = config.addressKey
export const unreadableSettings = "Nem sikerült beolvasni a beállításokat."
export const invalidDeskAddress = "Adj meg érvényes HTTP- vagy HTTPS-címet."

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

export function serverKeySlot(address: string) {
  // URL.parse also accepts incomplete forms such as https:desk.
  return /^https?:\/\/[^/\\]/i.test(address) ? keySlot(address) : undefined
}

export async function readDeskSettings(storage: Pick<ServerAddressStorage, "get">) {
  try {
    const address = await readServerAddress(storage) ?? ""
    return { address, apiKey: await readKey(storage, address) }
  } catch {
    return { address: "", apiKey: "", storageError: unreadableSettings }
  }
}

export async function saveDeskSettings(
  storage: Pick<ServerAddressStorage, "set">,
  address: string,
  apiKey: string,
) {
  const trimmed = address.trim()
  const slot = serverKeySlot(trimmed)
  if (!slot) return { addressError: trimmed ? invalidDeskAddress : "Add meg a Desk szerver címét." }
  try {
    await storage.set({ [key]: trimmed, [slot]: apiKey.trim() })
    return { saved: true }
  } catch {
    return { storageError: "Nem sikerült menteni a beállításokat." }
  }
}
