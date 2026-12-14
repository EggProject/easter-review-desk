import { readServerAddress, type ServerAddressStorage } from "../config/server-address.ts"

export async function allowedOrigin(
  storage: Pick<ServerAddressStorage, "get">,
  origin: string | undefined,
) {
  const address = await readServerAddress(storage).catch(() => undefined)
  if (!address || !URL.canParse(address)) return false
  const server = new URL(address)
  return (server.protocol === "http:" || server.protocol === "https:") && server.origin === origin
}
