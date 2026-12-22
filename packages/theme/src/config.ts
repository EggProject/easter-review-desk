import input from "../config.json" with { type: "json" }

export const modes = ["light", "dark"] as const

export type Mode = (typeof modes)[number]

export interface Theme {
  readonly id: string
  readonly label: string
  readonly modes: readonly [Mode, Mode]
  readonly file: string
}

export interface LiteralException {
  readonly path: string
  readonly literal: string
  readonly reason: string
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function exact(value: unknown, ...keys: string[]): value is Record<string, unknown> {
  return record(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
}

function fields(value: unknown, ...keys: string[]): Record<string, unknown> {
  if (!exact(value, ...keys)) throw new TypeError(`Expected theme fields: ${keys.join(", ")}`)
  return value
}

export function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(value)
}

export function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value
}

export function isMode(value: unknown): value is Mode {
  return modes.some((mode) => mode === value)
}

export function isModes(value: unknown): value is Theme["modes"] {
  return Array.isArray(value) && value.length === modes.length && modes.every((mode) => value.includes(mode))
}

// A repository path relative to its root, with no empty, dot or parent segment.
export function isRelativePath(value: unknown): value is string {
  return typeof value === "string" && value.split("/").every((segment) => /^[\w.-]+$/.test(segment) && !/^\.+$/.test(segment))
}

// A theme file stands in the package's src/themes folder and is a style sheet.
export function isThemeFile(value: unknown): value is string {
  return isRelativePath(value) && /^src\/themes\/.+\.css$/.test(value)
}

export function isTheme(value: unknown): value is Theme {
  return exact(value, "id", "label", "modes", "file") &&
    isIdentifier(value.id) && isText(value.label) && isModes(value.modes) && isThemeFile(value.file)
}

export function isLiteralException(value: unknown): value is LiteralException {
  return exact(value, "path", "literal", "reason") &&
    isRelativePath(value.path) && isText(value.literal) && isText(value.reason)
}

export function decodeConfig(value: unknown) {
  const root = fields(value, "default", "storageKey", "modeStorageKey", "preferenceRevisionKey", "themes", "literalGate")
  const { themes, storageKey, modeStorageKey, preferenceRevisionKey } = root
  if (!Array.isArray(themes) || themes.length === 0 || !themes.every(isTheme))
    throw new TypeError("Invalid theme registry")
  if (new Set(themes.map(({ id }) => id)).size !== themes.length ||
    new Set(themes.map(({ file }) => file)).size !== themes.length)
    throw new RangeError("Duplicate theme id or file")
  const fallback = themes.find(({ id }) => id === root.default)
  if (fallback === undefined) throw new RangeError("The default theme is not registered")
  if (!isIdentifier(storageKey)) throw new TypeError("Invalid theme storage key")
  if (!isIdentifier(modeStorageKey) || modeStorageKey === storageKey)
    throw new TypeError("Invalid or conflicting mode storage key")
  if (!isIdentifier(preferenceRevisionKey) || preferenceRevisionKey === storageKey || preferenceRevisionKey === modeStorageKey)
    throw new TypeError("Invalid or conflicting preference revision key")
  const { exceptions } = fields(root.literalGate, "exceptions")
  if (!Array.isArray(exceptions) || !exceptions.every(isLiteralException))
    throw new TypeError("Invalid colour literal exceptions")

  return Object.freeze({
    default: fallback.id,
    storageKey,
    modeStorageKey,
    preferenceRevisionKey,
    themes: Object.freeze(themes.map((theme) => Object.freeze({ ...theme, modes: Object.freeze(theme.modes) }))),
    literalGate: Object.freeze({ exceptions: Object.freeze(exceptions.map((exception) => Object.freeze({ ...exception }))) }),
  })
}

export const themeConfig = decodeConfig(input)
