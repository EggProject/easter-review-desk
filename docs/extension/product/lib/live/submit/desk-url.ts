import { readServerAddress, type ServerAddressStorage } from "../../config/server-address.ts"

export async function deskOrigin(storage: Pick<ServerAddressStorage, "get">): Promise<string | undefined> {
  const address = await readServerAddress(storage).catch(() => undefined)
  if (!address || !URL.canParse(address)) return undefined
  const url = new URL(address)
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined
  return url.origin
}

export async function deskEndpoint(
  storage: Pick<ServerAddressStorage, "get">,
  path: string,
): Promise<string | undefined> {
  const origin = await deskOrigin(storage)
  return origin === undefined ? undefined : new URL(path, origin).toString()
}
