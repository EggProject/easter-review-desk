export const unreadableSettings = "UnreadableSettings"
export const invalidDeskAddress = "InvalidDeskAddress"

export function serverOrigin(address: string, protocols: readonly string[]) {
  // URL.parse also accepts incomplete forms such as https:desk.
  if (!/^https?:\/\/[^/\\]/i.test(address)) return
  const url = URL.parse(address)
  if (url && protocols.includes(url.protocol)) return url.origin
}
