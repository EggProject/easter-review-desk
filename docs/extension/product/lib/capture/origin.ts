import { readServerAddress, type ServerAddressStorage } from "../config/server-address.ts"

export async function deskOrigin(
  storage: Pick<ServerAddressStorage, "get">,
): Promise<string | undefined> {
  const address = await readServerAddress(storage).catch(() => undefined)
  if (!address || !URL.canParse(address)) return undefined
  const server = new URL(address)
  return server.protocol === "http:" || server.protocol === "https:" ? server.origin : undefined
}

export async function allowedOrigin(
  storage: Pick<ServerAddressStorage, "get">,
  origin: string | undefined,
) {
  const configured = await deskOrigin(storage)
  return configured !== undefined && configured === origin
}
