import { expect } from "@effect/vitest"

export function checkShape(guard: (value: unknown) => boolean, valid: object, nested = false) {
  expect(guard(valid)).toBe(true)
  for (const invalid of [undefined, null, false, 1, ""]) expect(guard(invalid)).toBe(false)
  checkFields(guard, valid, nested ? "" : undefined)
}

function checkFields(guard: (value: unknown) => boolean, valid: object, path?: string) {
  for (const [key, field] of Object.entries(valid)) {
    const name = path ? path + "." + key : key
    const optional = path === "reviews" || path === "tooltips.widths" || path === "tooltips.views" ||
      path === "tooltips.sizes" || (path?.startsWith("scenes.") && ["view", "size", "labels"].includes(key))
    const missing = { ...valid }
    Reflect.deleteProperty(missing, key)
    expect(guard(missing), "missing " + name).toBe(Boolean(optional))
    const replace = (value: unknown) => guard({ ...valid, [key]: value })
    expect(replace(null), "invalid " + name).toBe(false)
    if (path === undefined) continue
    const part: unknown = field
    if (Array.isArray(part)) {
      expect(replace([null]), "invalid entry in " + name).toBe(false)
    } else if (typeof part === "object" && part !== null) {
      checkFields(replace, part, name)
    }
  }
}
