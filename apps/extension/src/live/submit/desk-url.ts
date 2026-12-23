import { keyHeaders } from "../../config/key.ts"
import {
  invalidDeskAddress, readServerAddress, serverKeySlot, unreadableSettings, type ServerAddressStorage,
} from "../../config/server-address.ts"
import type { DeskFailure } from "./failure.ts"

export async function deskEndpoint(
  storage: Pick<ServerAddressStorage, "get">,
  path: string,
  onKeySlot?: (slot: string) => void,
): Promise<{ url: string; headers: Record<string, string> } | { failure: DeskFailure }> {
  try {
    const address = (await readServerAddress(storage))?.trim()
    if (!address) return { failure: { _tag: "MissingDeskAddress" } }
    const slot = serverKeySlot(address)
    if (!slot) return { failure: { _tag: invalidDeskAddress } }
    onKeySlot?.(slot)
    const url = new URL(path, new URL(address).origin).href
    return { url, headers: await keyHeaders(storage, url) }
  } catch {
    return { failure: { _tag: unreadableSettings } }
  }
}
