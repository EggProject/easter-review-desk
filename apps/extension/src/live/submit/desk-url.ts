import { keyHeaders } from "../../config/key.ts"
import {
  invalidDeskAddress, readServerAddress, serverKeySlot, unreadableSettings, type ServerAddressStorage,
} from "../../config/server-address.ts"

export const missingDeskAddress = "Még nincs beállítva a Desk szerver címe"

export async function deskEndpoint(
  storage: Pick<ServerAddressStorage, "get">,
  path: string,
  onKeySlot?: (slot: string) => void,
): Promise<{ url: string; headers: Record<string, string> } | { message: string }> {
  try {
    const address = (await readServerAddress(storage))?.trim()
    if (!address) return { message: missingDeskAddress }
    const slot = serverKeySlot(address)
    if (!slot) return { message: invalidDeskAddress }
    onKeySlot?.(slot)
    const url = new URL(path, new URL(address).origin).href
    return { url, headers: await keyHeaders(storage, url) }
  } catch {
    return { message: unreadableSettings }
  }
}
