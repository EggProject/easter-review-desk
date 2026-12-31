import { observeLocalStorage } from "@easter-review-desk/chrome-integration/storage"
import { readServerAddress, type ServerAddressStorage } from "@easter-review-desk/extension-sign-in/address-storage"
import { invalidDeskAddress, serverOrigin, unreadableSettings } from "@easter-review-desk/extension-sign-in/server-address"
import { createDeskConnection } from "@easter-review-desk/extension-sign-in/extension-sign-in"
import { config } from "./settings.ts"

export function keySlot(address: string) {
  const origin = serverOrigin(address, config.protocols)
  return origin ? config.apiKeyPrefix + origin : undefined
}

export async function readKey(storage: Pick<ServerAddressStorage, "get">, address: string) {
  const slot = keySlot(address)
  if (!slot) return ""
  const value = (await storage.get(slot))[slot]
  return typeof value === "string" ? value : ""
}

export async function readDeskSettings(storage: Pick<ServerAddressStorage, "get">) {
  try {
    const address = await readServerAddress(storage) ?? ""
    return { address, apiKey: await readKey(storage, address) }
  } catch {
    return { address: "", apiKey: "", storageError: unreadableSettings } as const
  }
}

export async function saveDeskSettings(
  storage: Pick<ServerAddressStorage, "set">,
  address: string,
  apiKey: string,
) {
  const trimmed = address.trim()
  const slot = keySlot(trimmed)
  if (!slot) return { addressError: trimmed ? invalidDeskAddress : "AddressRequired" } as const
  try {
    await storage.set({ [config.addressKey]: trimmed, [slot]: apiKey.trim() })
    return { saved: true }
  } catch {
    return { storageError: "SaveFailed" } as const
  }
}

export function keyConnection(storage: Pick<ServerAddressStorage, "get">) {
  return createDeskConnection(storage, config, {
    async read(origin, watch) {
      watch?.(config.apiKeyPrefix + origin)
      const value = await readKey(storage, origin)
      const headers: Record<string, string> = value ? { "x-api-key": value } : {}
      return { origin, headers }
    },
    observe(listener) {
      return observeLocalStorage(config.storageArea, changes => {
        if (config.addressKey in changes) listener(config.addressKey)
        else for (const key of Object.keys(changes)) {
          if (key.startsWith(config.apiKeyPrefix)) listener(key)
        }
      })
    },
  })
}
