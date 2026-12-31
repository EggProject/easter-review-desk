import { readServerAddress, type ServerAddressStorage } from "./address-storage.ts"
import { invalidDeskAddress, serverOrigin, unreadableSettings } from "./config/server-address.ts"
import type { ExtensionSettings } from "./config/settings.ts"

export interface DeskAccess {
  readonly origin: string
  readonly accountId?: string
  readonly headers: Record<string, string>
}

export interface DeskCredentials {
  read(origin: string, watch?: (slot: string) => void): Promise<DeskAccess>
  readonly observe: (listener: (slot: string) => void) => () => void
}

export function createDeskConnection(
  storage: Pick<ServerAddressStorage, "get">,
  settings: Pick<ExtensionSettings, "protocols" | "reconnectMs">,
  credentials: DeskCredentials,
) {
  return {
    reconnectMs: settings.reconnectMs,
    observe: credentials.observe,
    async current(watch?: (slot: string) => void) {
      try {
        const address = (await readServerAddress(storage))?.trim()
        if (!address) return { failure: { _tag: "MissingDeskAddress" } } as const
        const origin = serverOrigin(address, settings.protocols)
        if (!origin) return { failure: { _tag: invalidDeskAddress } } as const
        const access = await credentials.read(origin, watch)
        if (access.origin !== origin || access.accountId?.trim() === "") {
          return { failure: { _tag: "ConnectionChanged" } } as const
        }
        return access
      } catch {
        return { failure: { _tag: unreadableSettings } } as const
      }
    },
  }
}

export type DeskConnection = ReturnType<typeof createDeskConnection>
