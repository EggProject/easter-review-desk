import { readServerAddress, type ServerAddressStorage } from "@easter-review-desk/extension-sign-in/address-storage"

import { serverOrigin } from "@easter-review-desk/extension-sign-in/server-address"

export async function deskOrigin(
  storage: Pick<ServerAddressStorage, "get">,
): Promise<string | undefined> {
  const address = await readServerAddress(storage).catch(() => undefined)
  return address ? serverOrigin(address, ["http:", "https:"]) : undefined
}

export async function allowedOrigin(
  storage: Pick<ServerAddressStorage, "get">,
  origin: string | undefined,
) {
  const configured = await deskOrigin(storage)
  return configured !== undefined && configured === origin
}
