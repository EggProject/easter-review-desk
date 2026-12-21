export interface Fixture {
  readonly desk: string
  readonly entry: string
  readonly targetId: string
  readonly targetData: object
}

export function isFixture(value: unknown): value is Fixture {
  return typeof value === "object" && value !== null &&
    "desk" in value && typeof value.desk === "string" &&
    "entry" in value && typeof value.entry === "string" &&
    "targetId" in value && typeof value.targetId === "string" &&
    "targetData" in value && typeof value.targetData === "object" && value.targetData !== null
}
