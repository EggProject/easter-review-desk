import type { DeskConnection } from "../../extension-sign-in.ts"

export async function deskEndpoint(connection: DeskConnection, path: string, watch?: (slot: string) => void) {
  const access = await connection.current(watch)
  if ("failure" in access) return access
  const url = URL.parse(path, access.origin)
  if (!url || url.origin !== access.origin) return { failure: { _tag: "InvalidDeskAddress" } } as const
  return { url: url.href, headers: access.headers }
}
