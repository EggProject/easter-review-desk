const loopbackOrigin =
  /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]+)?$/i

export function allowedOrigin(origin: string | undefined): boolean {
  if (!origin || !loopbackOrigin.test(origin) || origin.trim() !== origin) {
    return false
  }
  return URL.canParse(origin)
}
