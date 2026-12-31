// The simulated sheet, as it travels from the worker to the page. Every list is flat.
const lists = {
  // [x, y, ...] of every particle on the flat sheet.
  points: Float64Array,
  // The three particles, the plate and the three opposite edges of every triangle.
  triangles: Uint16Array,
  facets: Uint16Array,
  edgeAcross: Int32Array,
  // For every simulated frame: [x, y, z, ...] of the particles, the openness of their two faces, and the creases of the edges.
  positions: Float32Array,
  shade: Uint8Array,
  creases: Uint8Array,
}

export type CrumpledSheet = Readonly<{ width: number, height: number } & { [Name in keyof typeof lists]: InstanceType<(typeof lists)[Name]> }>

export function isCrumpledSheet(value: unknown): value is CrumpledSheet {
  if (typeof value !== "object" || value === null || !("width" in value && "height" in value)) return false
  return typeof value.width === "number" && typeof value.height === "number"
    && Object.entries(lists).every(([name, List]) => Reflect.get(value, name) instanceof List)
}
