import { deskOrigin } from "../../capture/origin.ts"
import type { ServerAddressStorage } from "../../config/server-address.ts"

export const unavailableDeskAddress = "A Desk szerver címe nem érhető el."

export async function deskEndpoint(
  storage: Pick<ServerAddressStorage, "get">,
  path: string,
): Promise<string | undefined> {
  const origin = await deskOrigin(storage)
  return origin === undefined ? undefined : new URL(path, origin).toString()
}
