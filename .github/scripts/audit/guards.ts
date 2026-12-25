export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string"
}

// Anything that lists its values as a map or a set does.
export interface Collection {
  readonly values: () => Iterable<unknown>
}

export function isCollection(value: unknown): value is Collection {
  return isRecord(value) && typeof value.values === "function"
}
