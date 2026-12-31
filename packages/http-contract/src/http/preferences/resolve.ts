// The first-paint script embeds this function, so keep its dependencies in the arguments.
export function resolvePreference<T>(
  server: unknown, cached: unknown, isValid: (value: unknown) => value is T, fallback: T,
): T {
  if (isValid(server)) return server
  return isValid(cached) ? cached : fallback
}
