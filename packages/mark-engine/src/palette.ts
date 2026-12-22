import type { MarkColor } from "@easter-review-desk/contract/domain/mark"
import input from "../config.json"

export interface Tone {
  readonly value: string
  readonly foreground: string
}

export type Palette = Readonly<Record<MarkColor, Tone>>

// The contract type checks this list: a missing or an extra colour name fails to compile.
const names = { red: true, blue: true, green: true, yellow: true, purple: true } satisfies Record<MarkColor, true>
const oklch = /^oklch\((?:\d+(?:\.\d+)?%? ){2}\d+(?:\.\d+)?(?: \/ \d+(?:\.\d+)?%?)?\)$/

function exactly(value: object, keys: readonly string[]): boolean {
  const own = Object.keys(value)
  return own.length === keys.length && own.every((key) => keys.includes(key))
}

export function isTone(value: unknown): value is Tone {
  return typeof value === "object" && value !== null && exactly(value, ["value", "foreground"]) &&
    "value" in value && typeof value.value === "string" && oklch.test(value.value) &&
    "foreground" in value && typeof value.foreground === "string" && oklch.test(value.foreground)
}

export function isPalette(value: unknown): value is Palette {
  return typeof value === "object" && value !== null && exactly(value, Object.keys(names)) &&
    Object.values(value).every(isTone)
}

export function decodePalette(value: unknown): Palette {
  if (!isPalette(value)) throw new TypeError("Invalid mark-engine palette")
  const tone = (entry: Tone) => Object.freeze({ value: entry.value, foreground: entry.foreground })
  const { red, blue, green, yellow, purple } = value
  return Object.freeze({ red: tone(red), blue: tone(blue), green: tone(green), yellow: tone(yellow), purple: tone(purple) })
}

export const palette = decodePalette(input.palette)

export function isColor(value: string): value is MarkColor {
  return Object.hasOwn(palette, value)
}
